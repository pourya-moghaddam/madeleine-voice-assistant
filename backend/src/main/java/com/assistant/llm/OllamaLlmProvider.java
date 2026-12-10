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
public class OllamaLlmProvider implements LlmProvider {

    private final RestClient restClient;
    private final PromptBuilder promptBuilder;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .build();
    private final String defaultBaseUrl;
    private final String defaultModel;

    public OllamaLlmProvider(
            RestClient.Builder restClientBuilder,
            PromptBuilder promptBuilder,
            ObjectMapper objectMapper,
            @Value("${assistant.llm.ollama.base-url:http://localhost:11434}") String defaultBaseUrl,
            @Value("${assistant.llm.ollama.model:qwen2.5:7b}") String defaultModel) {
        this.restClient = restClientBuilder.build();
        this.promptBuilder = promptBuilder;
        this.objectMapper = objectMapper;
        this.defaultBaseUrl = defaultBaseUrl;
        this.defaultModel = defaultModel;
    }

    @Override
    public AssistantSettings.LlmProviderType getType() {
        return AssistantSettings.LlmProviderType.OLLAMA;
    }

    @Override
    public IntentDecision decide(String userMessage, List<Routine> routines, AssistantSettings settings, String detectedLanguage) {
        String baseUrl = (settings.getOllamaBaseUrl() != null && !settings.getOllamaBaseUrl().isBlank())
                ? settings.getOllamaBaseUrl().replaceAll("/+$", "")
                : defaultBaseUrl;
        String model = (settings.getOllamaModel() != null && !settings.getOllamaModel().isBlank())
                ? settings.getOllamaModel()
                : defaultModel;

        String systemPrompt = promptBuilder.buildSystemPrompt(routines, settings, detectedLanguage);

        Map<String, Object> body = Map.of(
                "model", model,
                "stream", false,
                "format", "json",
                "messages", List.of(
                        Map.of("role", "system", "content", systemPrompt),
                        Map.of("role", "user", "content", userMessage)
                )
        );

        JsonNode response = restClient.post()
                .uri(baseUrl + "/api/chat")
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .retrieve()
                .body(JsonNode.class);

        String rawText = response != null ? response.path("message").path("content").asText("") : "";
        return promptBuilder.parseDecision(rawText);
    }

    @Override
    public IntentDecision streamDecide(
            String userMessage,
            List<Routine> routines,
            AssistantSettings settings,
            String detectedLanguage,
            Consumer<String> onReplyDelta) {
        String baseUrl = (settings.getOllamaBaseUrl() != null && !settings.getOllamaBaseUrl().isBlank())
                ? settings.getOllamaBaseUrl().replaceAll("/+$", "")
                : defaultBaseUrl;
        String model = (settings.getOllamaModel() != null && !settings.getOllamaModel().isBlank())
                ? settings.getOllamaModel()
                : defaultModel;

        String systemPrompt = promptBuilder.buildSystemPrompt(routines, settings, detectedLanguage);
        Map<String, Object> body = Map.of(
                "model", model,
                "stream", true,
                "format", "json",
                "messages", List.of(
                        Map.of("role", "system", "content", systemPrompt),
                        Map.of("role", "user", "content", userMessage)
                )
        );

        PromptBuilder.ReplyStreamExtractor extractor = new PromptBuilder.ReplyStreamExtractor(onReplyDelta);
        try {
            String jsonBody = objectMapper.writeValueAsString(body);
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(baseUrl + "/api/chat"))
                    .header("Content-Type", "application/json")
                    .timeout(Duration.ofSeconds(120))
                    .POST(HttpRequest.BodyPublishers.ofString(jsonBody, StandardCharsets.UTF_8))
                    .build();
            HttpResponse<InputStream> resp = httpClient.send(req, HttpResponse.BodyHandlers.ofInputStream());
            if (resp.statusCode() < 200 || resp.statusCode() >= 300) {
                return decide(userMessage, routines, settings);
            }
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(resp.body(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) {
                    if (line.isBlank()) continue;
                    JsonNode node = objectMapper.readTree(line);
                    String chunk = node.path("message").path("content").asText("");
                    if (!chunk.isEmpty()) {
                        extractor.acceptChunk(chunk);
                    }
                    if (node.path("done").asBoolean(false)) {
                        break;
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
}
