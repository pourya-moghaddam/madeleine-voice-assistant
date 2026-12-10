package com.assistant.llm;

import com.assistant.model.AssistantSettings;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.Map;

@Component
public class OpenRouterLlmProvider extends AbstractOpenAiCompatLlmProvider {

    public OpenRouterLlmProvider(
            RestClient.Builder restClientBuilder,
            PromptBuilder promptBuilder,
            ObjectMapper objectMapper,
            @Value("${assistant.llm.openrouter.base-url:https://openrouter.ai/api/v1}") String baseUrl,
            @Value("${assistant.llm.openrouter.api-key:}") String fallbackApiKey,
            @Value("${assistant.llm.openrouter.model:openrouter/free}") String defaultModel) {
        super(restClientBuilder, promptBuilder, objectMapper, baseUrl, fallbackApiKey, defaultModel);
    }

    @Override
    public AssistantSettings.LlmProviderType getType() {
        return AssistantSettings.LlmProviderType.OPENROUTER;
    }

    @Override
    protected String getProviderDisplayName() {
        return "OpenRouter";
    }

    @Override
    protected String getConfiguredApiKey(AssistantSettings settings) {
        return settings.getOpenrouterApiKey();
    }

    @Override
    protected String getConfiguredModel(AssistantSettings settings) {
        return settings.getOpenrouterModel();
    }

    @Override
    protected boolean useJsonResponseFormat() {
        // Not all free OpenRouter models support response_format=json_object; PromptBuilder extracts JSON cleanly.
        return false;
    }

    @Override
    protected Map<String, String> extraHeaders() {
        return Map.of(
                "HTTP-Referer", "http://localhost:8080",
                "X-Title", "Madeleine Voice Assistant"
        );
    }
}
