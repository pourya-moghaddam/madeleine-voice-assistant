package com.assistant.dto;

import com.assistant.model.AssistantSettings;
import lombok.Data;

import java.util.Map;

@Data
public class SettingsUpdateRequest {
    private AssistantSettings.LlmProviderType activeProvider;
    private String geminiApiKey;
    private String geminiModel;
    private String ollamaBaseUrl;
    private String ollamaModel;
    private String groqApiKey;
    private String groqModel;
    private String openrouterApiKey;
    private String openrouterModel;
    private String opencodeApiKey;
    private String opencodeModel;
    private Boolean ttsEnabled;
    private AssistantSettings.TtsEngineType ttsEngine;
    private String ttsVoice;
    private String customVoice;
    private Double ttsSpeed;
    private String activeCharacterId;
    private String language;
    private Map<String, AssistantSettings.CharacterConfig> characterConfigs;
}
