package com.assistant.model;

import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

/**
 * Persisted runtime settings for Bring-Your-Own-Key (BYOK) Gemini API or local Ollama.
 */
@Data
@Document(collection = "settings")
public class AssistantSettings {

    public static final String SINGLETON_ID = "default";

    public enum LlmProviderType {
        GEMINI,
        OLLAMA,
        GROQ,
        OPENROUTER,
        OPENCODE
    }

    public enum TtsEngineType {
        PIPER,
        OPENVOICE
    }

    public enum CharacterBehaviorMode {
        STRICT,
        IMMERSIVE
    }

    @Data
    public static class CharacterConfig {
        private String name;
        private TtsEngineType ttsEngine = TtsEngineType.PIPER;
        private String piperVoice;
        private String customVoice = "";
        private double ttsSpeed = 1.0;
        private String systemPrompt = "";
        private String vibe = "";
        private String avatarDataUrl = "";
        private String mouthTop = "45.0%";
        private boolean custom = false;
        private CharacterBehaviorMode behaviorMode = CharacterBehaviorMode.STRICT;
    }

    @Id
    private String id = SINGLETON_ID;

    private LlmProviderType activeProvider = LlmProviderType.GEMINI;
    private String geminiApiKey;
    private String geminiModel = "gemini-3.5-flash-lite";
    private String ollamaBaseUrl = "http://localhost:11434";
    private String ollamaModel = "qwen2.5:7b";
    private String groqApiKey;
    private String groqModel = "llama-3.3-70b-versatile";
    private String openrouterApiKey;
    private String openrouterModel = "openrouter/free";
    private String opencodeApiKey;
    private String opencodeModel = "big-pickle";
    private boolean ttsEnabled = true;
    private TtsEngineType ttsEngine = TtsEngineType.PIPER;
    private String ttsVoice = "en_US-amy-medium";
    private String customVoice = "";
    private double ttsSpeed = 1.0;
    private String activeCharacterId = "amy";
    private String language = "auto";
    private Map<String, CharacterConfig> characterConfigs = new HashMap<>();
    private Instant updatedAt = Instant.now();

    public void setCharacterConfigs(Map<String, CharacterConfig> characterConfigs) {
        this.characterConfigs = characterConfigs != null ? characterConfigs : new HashMap<>();
    }
}
