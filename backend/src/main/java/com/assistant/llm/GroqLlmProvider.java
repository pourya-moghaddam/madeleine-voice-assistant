package com.assistant.llm;

import com.assistant.model.AssistantSettings;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
public class GroqLlmProvider extends AbstractOpenAiCompatLlmProvider {

    public GroqLlmProvider(
            RestClient.Builder restClientBuilder,
            PromptBuilder promptBuilder,
            ObjectMapper objectMapper,
            @Value("${assistant.llm.groq.base-url:https://api.groq.com/openai/v1}") String baseUrl,
            @Value("${assistant.llm.groq.api-key:}") String fallbackApiKey,
            @Value("${assistant.llm.groq.model:llama-3.3-70b-versatile}") String defaultModel) {
        super(restClientBuilder, promptBuilder, objectMapper, baseUrl, fallbackApiKey, defaultModel);
    }

    @Override
    public AssistantSettings.LlmProviderType getType() {
        return AssistantSettings.LlmProviderType.GROQ;
    }

    @Override
    protected String getProviderDisplayName() {
        return "Groq";
    }

    @Override
    protected String getConfiguredApiKey(AssistantSettings settings) {
        return settings.getGroqApiKey();
    }

    @Override
    protected String getConfiguredModel(AssistantSettings settings) {
        return settings.getGroqModel();
    }
}
