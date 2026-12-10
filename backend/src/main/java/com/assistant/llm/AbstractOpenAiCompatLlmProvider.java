package com.assistant.llm;

import com.assistant.dto.IntentDecision;
import com.assistant.model.AssistantSettings;
import com.assistant.model.Routine;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

/**
 * Shared base for OpenAI-compatible Chat Completions providers (e.g., Groq, OpenRouter).
 */
public abstract class AbstractOpenAiCompatLlmProvider implements LlmProvider {

    protected final RestClient restClient;
    protected final PromptBuilder promptBuilder;
    protected final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .build();
    private final String baseUrl;
    private final String fallbackApiKey;
    private final String defaultModel;

    protected AbstractOpenAiCompatLlmProvider(
            RestClient.Builder restClientBuilder,
            PromptBuilder promptBuilder,
            ObjectMapper objectMapper,
            String baseUrl,
            String fallbackApiKey,
            String defaultModel) {
        this.restClient = restClientBuilder.build();
        this.promptBuilder = promptBuilder;
        this.objectMapper = objectMapper;
        this.baseUrl = baseUrl.replaceAll("/+$", "");
        this.fallbackApiKey = fallbackApiKey;
        this.defaultModel = defaultModel;
    }

    protected abstract String getProviderDisplayName();

    protected abstract String getConfiguredApiKey(AssistantSettings settings);

    protected abstract String getConfiguredModel(AssistantSettings settings);

    protected boolean useJsonResponseFormat() {
        return true;
    }

    protected Map<String, String> extraHeaders() {
        return Map.of();
    }

    @Override
    public IntentDecision decide(String userMessage, List<Routine> routines, AssistantSettings settings, String detectedLanguage) {
        String apiKey = resolveApiKey(settings);
        if (apiKey == null || apiKey.isBlank()) {
            return new IntentDecision(null, Map.of(), missingKeyMessage());
        }

        String model = resolveModel(settings);
        Map<String, Object> body = buildRequestBody(userMessage, routines, settings, detectedLanguage, model, false);

        RestClient.RequestBodySpec spec = restClient.post()
                .uri(baseUrl + "/chat/completions")
                .header("Authorization", "Bearer " + apiKey)
                .contentType(MediaType.APPLICATION_JSON);
        for (Map.Entry<String, String> h : extraHeaders().entrySet()) {
            spec = spec.header(h.getKey(), h.getValue());
        }

        JsonNode response = spec.body(body)
                .retrieve()
                .body(JsonNode.class);

        String rawText = extractMessageContent(response);
        return promptBuilder.parseDecision(rawText);
    }

    @Override
    public IntentDecision streamDecide(
            String userMessage,
            List<Routine> routines,
            AssistantSettings settings,
            String detectedLanguage,
            Consumer<String> onReplyDelta) {
        String apiKey = resolveApiKey(settings);
        if (apiKey == null || apiKey.isBlank()) {
            String msg = missingKeyMessage();
            onReplyDelta.accept(msg);
            return new IntentDecision(null, Map.of(), msg);
        }

        String model = resolveModel(settings);
        Map<String, Object> body = buildRequestBody(userMessage, routines, settings, detectedLanguage, model, true);

        PromptBuilder.ReplyStreamExtractor extractor = new PromptBuilder.ReplyStreamExtractor(onReplyDelta);
        try {
            String jsonBody = objectMapper.writeValueAsString(body);
            HttpRequest.Builder reqBuilder = HttpRequest.newBuilder()
                    .uri(URI.create(baseUrl + "/chat/completions"))
                    .header("Content-Type", "application/json")
                    .header("Authorization", "Bearer " + apiKey)
                    .timeout(Duration.ofSeconds(90))
                    .POST(HttpRequest.BodyPublishers.ofString(jsonBody, StandardCharsets.UTF_8));
            for (Map.Entry<String, String> h : extraHeaders().entrySet()) {
                reqBuilder.header(h.getKey(), h.getValue());
            }

            HttpResponse<InputStream> resp = httpClient.send(reqBuilder.build(), HttpResponse.BodyHandlers.ofInputStream());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                return decide(userMessage, routines, settings, detectedLanguage);
            }
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(resp.body(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (!line.startsWith("data:")) continue;
                    String payload = line.substring(5).trim();
                    if (payload.isEmpty() || "[DONE]".equals(payload)) continue;
                    JsonNode node = objectMapper.readTree(payload);
                    String chunk = extractDeltaContent(node);
                    if (!chunk.isEmpty()) {
                        extractor.acceptChunk(chunk);
                    }
                }
            }
            return promptBuilder.parseDecision(extractor.getRaw());
        } catch (Exception e) {
            if (!extractor.getRaw().isBlank()) {
                return promptBuilder.parseDecision(extractor.getRaw());
            }
            return decide(userMessage, routines, settings, detectedLanguage);
        }
    }

    private String missingKeyMessage() {
        return getProviderDisplayName() + " API key is not configured. Open Settings to paste your API key or switch providers.";
    }

    private String resolveApiKey(AssistantSettings settings) {
        String configured = getConfiguredApiKey(settings);
        return (configured != null && !configured.isBlank()) ? configured : fallbackApiKey;
    }

    private String resolveModel(AssistantSettings settings) {
        String configured = getConfiguredModel(settings);
        return (configured != null && !configured.isBlank()) ? configured : defaultModel;
    }

    private Map<String, Object> buildRequestBody(
            String userMessage,
            List<Routine> routines,
            AssistantSettings settings,
            String detectedLanguage,
            String model,
            boolean stream) {
        String systemPrompt = promptBuilder.buildSystemPrompt(routines, settings, detectedLanguage);
        Map<String, Object> body = new HashMap<>();
        body.put("model", model);
        body.put("temperature", 0.2);
        body.put("stream", stream);
        if (useJsonResponseFormat()) {
            body.put("response_format", Map.of("type", "json_object"));
        }
        body.put("messages", List.of(
                Map.of("role", "system", "content", systemPrompt),
                Map.of("role", "user", "content", userMessage)
        ));
        return body;
    }

    private String extractMessageContent(JsonNode response) {
        if (response == null) {
            return "";
        }
        JsonNode choices = response.get("choices");
        if (choices != null && choices.isArray() && !choices.isEmpty()) {
            return choices.get(0).path("message").path("content").asText("");
        }
        return "";
    }

    private String extractDeltaContent(JsonNode response) {
        if (response == null) {
            return "";
        }
        JsonNode choices = response.get("choices");
        if (choices != null && choices.isArray() && !choices.isEmpty()) {
            return choices.get(0).path("delta").path("content").asText("");
        }
        return "";
    }
}
