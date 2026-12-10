package com.assistant.llm;

import com.assistant.model.AssistantSettings;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
public class OpenCodeLlmProvider extends AbstractOpenAiCompatLlmProvider {

    public OpenCodeLlmProvider(
            RestClient.Builder restClientBuilder,
            PromptBuilder promptBuilder,
            ObjectMapper objectMapper,
            @Value("${assistant.llm.opencode.base-url:https://opencode.ai/zen/v1}") String baseUrl,
            @Value("${assistant.llm.opencode.api-key:}") String fallbackApiKey,
            @Value("${assistant.llm.opencode.model:big-pickle}") String defaultModel) {
        super(restClientBuilder, promptBuilder, objectMapper, baseUrl, fallbackApiKey, defaultModel);
    }

    @Override
    public AssistantSettings.LlmProviderType getType() {
        return AssistantSettings.LlmProviderType.OPENCODE;
    }

    @Override
    protected String getProviderDisplayName() {
        return "OpenCode Zen";
    }

    @Override
    protected String getConfiguredApiKey(AssistantSettings settings) {
        return settings.getOpencodeApiKey();
    }

    @Override
    protected String getConfiguredModel(AssistantSettings settings) {
        String model = settings.getOpencodeModel();
        if (model != null && model.startsWith("opencode/")) {
            return model.substring("opencode/".length());
        }
        return model;
    }

    @Override
    protected boolean useJsonResponseFormat() {
        // Rotating free Zen models may not support response_format=json_object; PromptBuilder extracts JSON cleanly.
        return false;
    }
}
