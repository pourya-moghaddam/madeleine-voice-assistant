package com.assistant.service;

import com.assistant.dto.SettingsUpdateRequest;
import com.assistant.model.AssistantSettings;
import com.assistant.repository.AssistantSettingsRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.Instant;

@Service
public class SettingsService {

    private final AssistantSettingsRepository repository;
    private final AssistantSettings.LlmProviderType defaultProvider;
    private final String defaultGeminiKey;
    private final String defaultGeminiModel;
    private final String defaultOllamaUrl;
    private final String defaultOllamaModel;
    private final String defaultGroqKey;
    private final String defaultGroqModel;
    private final String defaultOpenrouterKey;
    private final String defaultOpenrouterModel;
    private final String defaultOpencodeKey;
    private final String defaultOpencodeModel;

    public SettingsService(
            AssistantSettingsRepository repository,
            @Value("${assistant.llm.default-provider:GEMINI}") AssistantSettings.LlmProviderType defaultProvider,
            @Value("${assistant.llm.gemini.api-key:}") String defaultGeminiKey,
            @Value("${assistant.llm.gemini.model:gemini-3.5-flash-lite}") String defaultGeminiModel,
            @Value("${assistant.llm.ollama.base-url:http://localhost:11434}") String defaultOllamaUrl,
            @Value("${assistant.llm.ollama.model:qwen2.5:7b}") String defaultOllamaModel,
            @Value("${assistant.llm.groq.api-key:}") String defaultGroqKey,
            @Value("${assistant.llm.groq.model:llama-3.3-70b-versatile}") String defaultGroqModel,
            @Value("${assistant.llm.openrouter.api-key:}") String defaultOpenrouterKey,
            @Value("${assistant.llm.openrouter.model:openrouter/free}") String defaultOpenrouterModel,
            @Value("${assistant.llm.opencode.api-key:}") String defaultOpencodeKey,
            @Value("${assistant.llm.opencode.model:big-pickle}") String defaultOpencodeModel) {
        this.repository = repository;
        this.defaultProvider = defaultProvider;
        this.defaultGeminiKey = defaultGeminiKey;
        this.defaultGeminiModel = defaultGeminiModel;
        this.defaultOllamaUrl = defaultOllamaUrl;
        this.defaultOllamaModel = defaultOllamaModel;
        this.defaultGroqKey = defaultGroqKey;
        this.defaultGroqModel = defaultGroqModel;
        this.defaultOpenrouterKey = defaultOpenrouterKey;
        this.defaultOpenrouterModel = defaultOpenrouterModel;
        this.defaultOpencodeKey = defaultOpencodeKey;
        this.defaultOpencodeModel = defaultOpencodeModel;
    }

    public AssistantSettings getSettings() {
        return repository.findById(AssistantSettings.SINGLETON_ID)
                .orElseGet(this::createDefaultSettings);
    }

    public AssistantSettings updateSettings(SettingsUpdateRequest req) {
        AssistantSettings settings = getSettings();
        if (req.getActiveProvider() != null) {
            settings.setActiveProvider(req.getActiveProvider());
        }
        if (req.getGeminiApiKey() != null && !req.getGeminiApiKey().startsWith("****")) {
            settings.setGeminiApiKey(req.getGeminiApiKey().trim());
        }
        if (req.getGeminiModel() != null && !req.getGeminiModel().isBlank()) {
            settings.setGeminiModel(req.getGeminiModel().trim());
        }
        if (req.getOllamaBaseUrl() != null && !req.getOllamaBaseUrl().isBlank()) {
            settings.setOllamaBaseUrl(req.getOllamaBaseUrl().trim());
        }
        if (req.getOllamaModel() != null && !req.getOllamaModel().isBlank()) {
            settings.setOllamaModel(req.getOllamaModel().trim());
        }
        if (req.getGroqApiKey() != null && !req.getGroqApiKey().startsWith("****")) {
            settings.setGroqApiKey(req.getGroqApiKey().trim());
        }
        if (req.getGroqModel() != null && !req.getGroqModel().isBlank()) {
            settings.setGroqModel(req.getGroqModel().trim());
        }
        if (req.getOpenrouterApiKey() != null && !req.getOpenrouterApiKey().startsWith("****")) {
            settings.setOpenrouterApiKey(req.getOpenrouterApiKey().trim());
        }
        if (req.getOpenrouterModel() != null && !req.getOpenrouterModel().isBlank()) {
            settings.setOpenrouterModel(req.getOpenrouterModel().trim());
        }
        if (req.getOpencodeApiKey() != null && !req.getOpencodeApiKey().startsWith("****")) {
            settings.setOpencodeApiKey(req.getOpencodeApiKey().trim());
        }
        if (req.getOpencodeModel() != null && !req.getOpencodeModel().isBlank()) {
            settings.setOpencodeModel(req.getOpencodeModel().trim());
        }
        if (req.getTtsEnabled() != null) {
            settings.setTtsEnabled(req.getTtsEnabled());
        }
        if (req.getTtsEngine() != null) {
            settings.setTtsEngine(req.getTtsEngine());
        }
        if (req.getTtsVoice() != null && !req.getTtsVoice().isBlank()) {
            settings.setTtsVoice(req.getTtsVoice().trim());
        }
        if (req.getCustomVoice() != null) {
            settings.setCustomVoice(req.getCustomVoice().trim());
        }
        if (req.getTtsSpeed() != null) {
            settings.setTtsSpeed(Math.max(0.5, Math.min(2.0, req.getTtsSpeed())));
        }
        if (req.getActiveCharacterId() != null && !req.getActiveCharacterId().isBlank()) {
            settings.setActiveCharacterId(req.getActiveCharacterId().trim());
        }
        if (req.getLanguage() != null && !req.getLanguage().isBlank()) {
            settings.setLanguage(req.getLanguage().trim().toLowerCase());
        }
        if (req.getCharacterConfigs() != null) {
            settings.setCharacterConfigs(req.getCharacterConfigs());
        }
        AssistantSettings.CharacterConfig activeCfg = settings.getCharacterConfigs().get(settings.getActiveCharacterId());
        if (activeCfg != null) {
            if (activeCfg.getTtsEngine() != null) {
                settings.setTtsEngine(activeCfg.getTtsEngine());
            }
            if (activeCfg.getPiperVoice() != null && !activeCfg.getPiperVoice().isBlank()) {
                settings.setTtsVoice(activeCfg.getPiperVoice());
            }
            if (activeCfg.getCustomVoice() != null) {
                settings.setCustomVoice(activeCfg.getCustomVoice());
            }
            if (activeCfg.getTtsSpeed() > 0) {
                settings.setTtsSpeed(Math.max(0.5, Math.min(2.0, activeCfg.getTtsSpeed())));
            }
        }
        settings.setUpdatedAt(Instant.now());
        return repository.save(settings);
    }

    private AssistantSettings createDefaultSettings() {
        AssistantSettings settings = new AssistantSettings();
        settings.setId(AssistantSettings.SINGLETON_ID);
        settings.setActiveProvider(defaultProvider);
        settings.setGeminiApiKey(defaultGeminiKey);
        settings.setGeminiModel(defaultGeminiModel);
        settings.setOllamaBaseUrl(defaultOllamaUrl);
        settings.setOllamaModel(defaultOllamaModel);
        settings.setGroqApiKey(defaultGroqKey);
        settings.setGroqModel(defaultGroqModel);
        settings.setOpenrouterApiKey(defaultOpenrouterKey);
        settings.setOpenrouterModel(defaultOpenrouterModel);
        settings.setOpencodeApiKey(defaultOpencodeKey);
        settings.setOpencodeModel(defaultOpencodeModel);
        settings.setTtsEnabled(true);
        settings.setTtsEngine(AssistantSettings.TtsEngineType.PIPER);
        settings.setTtsVoice("en_US-lessac-medium");
        settings.setCustomVoice("");
        settings.setTtsSpeed(1.0);
        return repository.save(settings);
    }
}
