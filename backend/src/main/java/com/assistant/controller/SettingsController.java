package com.assistant.controller;

import com.assistant.dto.SettingsUpdateRequest;
import com.assistant.model.AssistantSettings;
import com.assistant.service.SettingsService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/settings")
@RequiredArgsConstructor
public class SettingsController {

    private final SettingsService settingsService;

    @GetMapping
    public AssistantSettings getSettings() {
        return masked(settingsService.getSettings());
    }

    @PutMapping
    public AssistantSettings updateSettings(@RequestBody SettingsUpdateRequest request) {
        return masked(settingsService.updateSettings(request));
    }

    private AssistantSettings masked(AssistantSettings source) {
        AssistantSettings copy = new AssistantSettings();
        copy.setId(source.getId());
        copy.setActiveProvider(source.getActiveProvider());
        copy.setGeminiModel(source.getGeminiModel());
        copy.setOllamaBaseUrl(source.getOllamaBaseUrl());
        copy.setOllamaModel(source.getOllamaModel());
        copy.setGroqModel(source.getGroqModel() != null && !source.getGroqModel().isBlank() ? source.getGroqModel() : "llama-3.3-70b-versatile");
        copy.setOpenrouterModel(source.getOpenrouterModel() != null && !source.getOpenrouterModel().isBlank() ? source.getOpenrouterModel() : "openrouter/free");
        copy.setOpencodeModel(source.getOpencodeModel() != null && !source.getOpencodeModel().isBlank() ? source.getOpencodeModel() : "big-pickle");
        copy.setTtsEnabled(source.isTtsEnabled());
        copy.setTtsEngine(source.getTtsEngine() != null ? source.getTtsEngine() : AssistantSettings.TtsEngineType.PIPER);
        copy.setTtsVoice(source.getTtsVoice());
        copy.setCustomVoice(source.getCustomVoice() != null ? source.getCustomVoice() : "");
        copy.setTtsSpeed(source.getTtsSpeed() > 0 ? source.getTtsSpeed() : 1.0);
        copy.setActiveCharacterId(source.getActiveCharacterId() != null ? source.getActiveCharacterId() : "amy");
        copy.setLanguage(source.getLanguage() != null && !source.getLanguage().isBlank() ? source.getLanguage() : "auto");
        copy.setCharacterConfigs(source.getCharacterConfigs());
        copy.setUpdatedAt(source.getUpdatedAt());

        copy.setGeminiApiKey(maskKey(source.getGeminiApiKey()));
        copy.setGroqApiKey(maskKey(source.getGroqApiKey()));
        copy.setOpenrouterApiKey(maskKey(source.getOpenrouterApiKey()));
        copy.setOpencodeApiKey(maskKey(source.getOpencodeApiKey()));
        return copy;
    }

    private String maskKey(String key) {
        if (key != null && !key.isBlank()) {
            String suffix = key.length() > 4 ? key.substring(key.length() - 4) : "";
            return "****" + suffix;
        }
        return "";
    }
}
