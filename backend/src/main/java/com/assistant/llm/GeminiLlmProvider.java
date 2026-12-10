package com.assistant.llm;

import com.assistant.dto.IntentDecision;
import com.assistant.model.AssistantSettings;
import com.assistant.model.Routine;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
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
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

@Component
public class GeminiLlmProvider implements LlmProvider {

    private final RestClient restClient;
    private final PromptBuilder promptBuilder;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .build();
    private final String baseUrl;
    private final String fallbackApiKey;
    private final String defaultModel;

    public GeminiLlmProvider(
            RestClient.Builder restClientBuilder,
            PromptBuilder promptBuilder,
            ObjectMapper objectMapper,
            @Value("${assistant.llm.gemini.base-url:https://generativelanguage.googleapis.com/v1beta}") String baseUrl,
            @Value("${assistant.llm.gemini.api-key:}") String fallbackApiKey,
            @Value("${assistant.llm.gemini.model:gemini-2.5-flash}") String defaultModel) {
        this.restClient = restClientBuilder.build();
        this.promptBuilder = promptBuilder;
        this.objectMapper = objectMapper;
        this.baseUrl = baseUrl;
        this.fallbackApiKey = fallbackApiKey;
        this.defaultModel = defaultModel;
    }

    @Override
    public AssistantSettings.LlmProviderType getType() {
        return AssistantSettings.LlmProviderType.GEMINI;
    }

    @Override
    public IntentDecision decide(String userMessage, List<Routine> routines, AssistantSettings settings, String detectedLanguage) {
        String apiKey = (settings.getGeminiApiKey() != null && !settings.getGeminiApiKey().isBlank())
                ? settings.getGeminiApiKey()
                : fallbackApiKey;

        if (apiKey == null || apiKey.isBlank()) {
            return new IntentDecision(
                    null,
                    Map.of(),
                    "Gemini API key is not configured. Open Settings to paste your BYOK Gemini API key or switch to Ollama."
            );
        }

        String model = (settings.getGeminiModel() != null && !settings.getGeminiModel().isBlank())
                ? settings.getGeminiModel()
                : defaultModel;

        String systemPrompt = promptBuilder.buildSystemPrompt(routines, settings, detectedLanguage);

        Map<String, Object> body = Map.of(
                "systemInstruction", Map.of(
                        "parts", List.of(Map.of("text", systemPrompt))
                ),
                "contents", List.of(Map.of(
                        "role", "user",
                        "parts", List.of(Map.of("text", userMessage))
                )),
                "generationConfig", Map.of(
                        "temperature", 0.2,
                        "responseMimeType", "application/json"
                )
        );

        String url = String.format("%s/models/%s:generateContent?key=%s", baseUrl, model, apiKey);

        JsonNode response = restClient.post()
                .uri(url)
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .body(JsonNode.class);

        String rawText = extractCandidateText(response);
        return promptBuilder.parseDecision(rawText);
    }

    @Override
    public IntentDecision streamDecide(
            String userMessage,
            List<Routine> routines,
            AssistantSettings settings,
            String detectedLanguage,
            Consumer<String> onReplyDelta) {
        String apiKey = (settings.getGeminiApiKey() != null && !settings.getGeminiApiKey().isBlank())
                ? settings.getGeminiApiKey()
                : fallbackApiKey;
        if (apiKey == null || apiKey.isBlank()) {
            String msg = "Gemini API key is not configured. Open Settings to paste your BYOK Gemini API key or switch to Ollama.";
            onReplyDelta.accept(msg);
            return new IntentDecision(null, Map.of(), msg);
        }

        String model = (settings.getGeminiModel() != null && !settings.getGeminiModel().isBlank())
                ? settings.getGeminiModel()
                : defaultModel;

        String systemPrompt = promptBuilder.buildSystemPrompt(routines, settings, detectedLanguage);
        Map<String, Object> body = Map.of(
                "systemInstruction", Map.of(
                        "parts", List.of(Map.of("text", systemPrompt))
                ),
                "contents", List.of(Map.of(
                        "role", "user",
                        "parts", List.of(Map.of("text", userMessage))
                )),
                "generationConfig", Map.of(
                        "temperature", 0.2,
                        "responseMimeType", "application/json"
                )
        );

        String url = String.format("%s/models/%s:streamGenerateContent?alt=sse&key=%s", baseUrl, model, apiKey);
        PromptBuilder.ReplyStreamExtractor extractor = new PromptBuilder.ReplyStreamExtractor(onReplyDelta);
        try {
            String jsonBody = objectMapper.writeValueAsString(body);
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(url))
                    .header("Content-Type", "application/json")
                    .timeout(Duration.ofSeconds(90))
                    .POST(HttpRequest.BodyPublishers.ofString(jsonBody, StandardCharsets.UTF_8))
                    .build();
            HttpResponse<InputStream> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofInputStream());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                return decide(userMessage, routines, settings);
            }
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(resp.body(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (!line.startsWith("data:")) continue;
                    String payload = line.substring(5).trim();
                    if (payload.isEmpty() || "[DONE]".equals(payload)) continue;
                    JsonNode node = objectMapper.readTree(payload);
                    String chunk = extractCandidateText(node);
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
            return decide(userMessage, routines, settings);
        }
    }

    private String extractCandidateText(JsonNode response) {
        if (response == null) {
            return "";
        }
        JsonNode candidates = response.get("candidates");
        if (candidates != null && candidates.isArray() && !candidates.isEmpty()) {
            JsonNode parts = candidates.get(0).path("content").path("parts");
            if (parts.isArray() && !parts.isEmpty()) {
                return parts.get(0).path("text").asText("");
            }
        }
        return "";
    }
}
