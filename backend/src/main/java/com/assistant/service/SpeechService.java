package com.assistant.service;

import com.assistant.model.AssistantSettings;
import com.fasterxml.jackson.databind.JsonNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;

import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Integrates with local whisper.cpp HTTP server (STT), Piper HTTP server (TTS),
 * and OpenVoice v2 HTTP server (zero-shot voice cloning TTS).
 */
@Slf4j
@Service
public class SpeechService {

    private final RestClient restClient;
    private final String whisperUrl;
    private final String piperUrl;
    private final String openVoiceUrl;

    public SpeechService(
            RestClient.Builder restClientBuilder,
            @Value("${assistant.speech.whisper-url:http://localhost:8081/inference}") String whisperUrl,
            @Value("${assistant.speech.piper-url:http://localhost:5000}") String piperUrl,
            @Value("${assistant.speech.openvoice-url:http://localhost:5001}") String openVoiceUrl) {
        this.restClient = restClientBuilder
                .requestFactory(new org.springframework.http.client.JdkClientHttpRequestFactory(
                        java.net.http.HttpClient.newBuilder()
                                .version(java.net.http.HttpClient.Version.HTTP_1_1)
                                .connectTimeout(java.time.Duration.ofSeconds(10))
                                .build()))
                .build();
        this.whisperUrl = whisperUrl;
        this.piperUrl = piperUrl;
        this.openVoiceUrl = openVoiceUrl;
    }

    public record TranscriptionResult(String text, String language) {}

    private static final Map<String, String> LANGUAGE_PIPER_VOICES = Map.ofEntries(
            Map.entry("fa", "fa_IR-amir-medium"),
            Map.entry("es", "es_ES-sharvard-medium"),
            Map.entry("fr", "fr_FR-siwis-medium"),
            Map.entry("de", "de_DE-thorsten-medium"),
            Map.entry("it", "it_IT-paola-medium"),
            Map.entry("pt", "pt_BR-faber-medium"),
            Map.entry("ru", "ru_RU-dmitri-medium"),
            Map.entry("tr", "tr_TR-dfki-medium"),
            Map.entry("ar", "ar_JO-kareem-medium"),
            Map.entry("zh", "zh_CN-huayan-medium"),
            Map.entry("nl", "nl_NL-mls_5809-low"),
            Map.entry("pl", "pl_PL-gosia-medium"),
            Map.entry("uk", "uk_UA-lada-x_low")
    );

    private static final Map<String, String> LANGUAGE_ALIASES = Map.ofEntries(
            Map.entry("english", "en"),
            Map.entry("persian", "fa"),
            Map.entry("farsi", "fa"),
            Map.entry("spanish", "es"),
            Map.entry("french", "fr"),
            Map.entry("german", "de"),
            Map.entry("italian", "it"),
            Map.entry("portuguese", "pt"),
            Map.entry("russian", "ru"),
            Map.entry("turkish", "tr"),
            Map.entry("arabic", "ar"),
            Map.entry("chinese", "zh"),
            Map.entry("japanese", "ja"),
            Map.entry("korean", "ko"),
            Map.entry("dutch", "nl"),
            Map.entry("polish", "pl"),
            Map.entry("ukrainian", "uk")
    );

    private static final java.util.Set<String> OPENVOICE_LANGUAGES = java.util.Set.of("en", "es", "fr", "zh", "ja", "ko");

    public String transcribe(byte[] wavBytes, String filename) {
        return transcribeWithLanguage(wavBytes, filename, "auto").text();
    }

    public TranscriptionResult transcribeWithLanguage(byte[] wavBytes, String filename, String languageHint) {
        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        body.add("file", new ByteArrayResource(wavBytes) {
            @Override
            public String getFilename() {
                return filename != null ? filename : "audio.wav";
            }
        });
        body.add("response_format", "verbose_json");
        String langParam = (languageHint != null && !languageHint.isBlank() && !"auto".equalsIgnoreCase(languageHint))
                ? normalizeLangCode(languageHint)
                : "auto";
        body.add("language", langParam);

        JsonNode response = restClient.post()
                .uri(whisperUrl)
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(body)
                .retrieve()
                .body(JsonNode.class);

        if (response == null || !response.hasNonNull("text")) {
            throw new IllegalStateException("whisper.cpp returned an empty transcription");
        }
        String text = response.get("text").asText().trim();
        String detected = normalizeLangCode(response.path("language").asText(""));
        if (detected.isEmpty() && !"auto".equals(langParam)) {
            detected = langParam;
        }
        if (detected.isEmpty()) {
            detected = detectScriptLanguage(text);
        }
        return new TranscriptionResult(text, detected.isEmpty() ? "en" : detected);
    }

    public Optional<String> synthesizeBase64ForLanguage(
            String text,
            AssistantSettings settings,
            String detectedLang) {
        if (text == null || text.isBlank()) {
            return Optional.empty();
        }
        AssistantSettings.TtsEngineType engine = settings.getTtsEngine() != null
                ? settings.getTtsEngine()
                : AssistantSettings.TtsEngineType.PIPER;
        String defaultVoice = engine == AssistantSettings.TtsEngineType.OPENVOICE
                ? settings.getCustomVoice()
                : settings.getTtsVoice();
        String langHint = (detectedLang != null && !detectedLang.isBlank() && !"auto".equalsIgnoreCase(detectedLang))
                ? detectedLang
                : settings.getLanguage();
        return synthesizeForLanguage(text, engine, defaultVoice, settings.getTtsSpeed(), langHint)
                .map(bytes -> Base64.getEncoder().encodeToString(bytes));
    }

    public Optional<byte[]> synthesizeForLanguage(
            String text,
            AssistantSettings.TtsEngineType engine,
            String voice,
            double speed,
            String languageHint) {
        if (text == null || text.isBlank()) {
            return Optional.empty();
        }
        String scriptLang = detectScriptLanguage(text);
        String lang = !"en".equals(scriptLang) ? scriptLang : normalizeLangCode(languageHint);
        if (lang.isEmpty() || "auto".equals(lang)) {
            lang = scriptLang;
        }

        if (!lang.isEmpty() && !"en".equals(lang)) {
            if (engine == AssistantSettings.TtsEngineType.OPENVOICE && OPENVOICE_LANGUAGES.contains(lang)) {
                return synthesize(text, engine, voice, speed);
            }
            String piperLangVoice = LANGUAGE_PIPER_VOICES.get(lang);
            if (piperLangVoice != null) {
                return synthesize(text, AssistantSettings.TtsEngineType.PIPER, piperLangVoice, speed);
            }
            return Optional.empty();
        }

        return synthesize(text, engine, voice, speed);
    }

    public static String normalizeLangCode(String raw) {
        if (raw == null || raw.isBlank()) return "";
        String lower = raw.trim().toLowerCase();
        if (LANGUAGE_ALIASES.containsKey(lower)) {
            return LANGUAGE_ALIASES.get(lower);
        }
        if (lower.length() >= 2 && (lower.length() == 2 || lower.charAt(2) == '-' || lower.charAt(2) == '_')) {
            return lower.substring(0, 2);
        }
        return lower;
    }

    public static String detectScriptLanguage(String text) {
        if (text == null || text.isBlank()) return "en";
        int arabicPersian = 0;
        int persianSpecific = 0;
        int cyrillic = 0;
        int cjk = 0;
        int kana = 0;
        int hangul = 0;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '\u067E' || c == '\u0686' || c == '\u0698' || c == '\u06AF' || c == '\u06CC' || c == '\u06A9') {
                persianSpecific++;
                arabicPersian++;
            } else if (c >= '\u0600' && c <= '\u06FF') {
                arabicPersian++;
            } else if (c >= '\u0400' && c <= '\u04FF') {
                cyrillic++;
            } else if ((c >= '\u3040' && c <= '\u30FF')) {
                kana++;
            } else if (c >= '\uAC00' && c <= '\uD7AF') {
                hangul++;
            } else if (c >= '\u4E00' && c <= '\u9FFF') {
                cjk++;
            }
        }
        if (persianSpecific > 0) return "fa";
        if (arabicPersian > 2) return "ar";
        if (cyrillic > 2) return "ru";
        if (kana > 1) return "ja";
        if (hangul > 1) return "ko";
        if (cjk > 1) return "zh";
        return "en";
    }

    public Optional<byte[]> synthesize(String text) {
        return synthesize(text, AssistantSettings.TtsEngineType.PIPER, "en_US-lessac-medium", 1.0);
    }

    public Optional<byte[]> synthesize(String text, String voice, double speed) {
        return synthesize(text, AssistantSettings.TtsEngineType.PIPER, voice, speed);
    }

    public Optional<byte[]> synthesize(
            String text,
            AssistantSettings.TtsEngineType engine,
            String voice,
            double speed) {
        if (text == null || text.isBlank()) {
            return Optional.empty();
        }
        double clampedSpeed = Math.max(0.5, Math.min(2.0, speed > 0 ? speed : 1.0));
        if (engine == AssistantSettings.TtsEngineType.OPENVOICE) {
            return synthesizeOpenVoice(text, voice, clampedSpeed);
        }
        return synthesizePiper(text, voice, clampedSpeed);
    }

    private Optional<byte[]> synthesizePiper(String text, String voice, double speed) {
        double lengthScale = 1.0 / speed;
        String resolvedVoice = (voice != null && !voice.isBlank()) ? voice : "en_US-lessac-medium";
        try {
            byte[] audio = restClient.post()
                    .uri(piperUrl)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of(
                            "text", text,
                            "voice", resolvedVoice,
                            "lengthScale", lengthScale
                    ))
                    .retrieve()
                    .body(byte[].class);
            if (audio != null && audio.length > 0) {
                return Optional.of(audio);
            }
        } catch (Exception e) {
            log.warn("Piper TTS unavailable at {}: {}", piperUrl, e.getMessage());
        }
        return Optional.empty();
    }

    private Optional<byte[]> synthesizeOpenVoice(String text, String voice, double speed) {
        String resolvedVoice = voice != null ? voice.trim() : "";
        try {
            byte[] audio = restClient.post()
                    .uri(openVoiceUrl)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(Map.of(
                            "text", text,
                            "voice", resolvedVoice,
                            "speed", speed
                    ))
                    .retrieve()
                    .body(byte[].class);
            if (audio != null && audio.length > 0) {
                return Optional.of(audio);
            }
        } catch (Exception e) {
            log.warn("OpenVoice TTS unavailable at {}: {}", openVoiceUrl, e.getMessage());
        }
        return Optional.empty();
    }

    public Optional<String> synthesizeBase64(String text) {
        return synthesize(text).map(bytes -> Base64.getEncoder().encodeToString(bytes));
    }

    public Optional<String> synthesizeBase64(String text, String voice, double speed) {
        return synthesize(text, voice, speed).map(bytes -> Base64.getEncoder().encodeToString(bytes));
    }

    public Optional<String> synthesizeBase64(
            String text,
            AssistantSettings.TtsEngineType engine,
            String voice,
            double speed) {
        return synthesize(text, engine, voice, speed)
                .map(bytes -> Base64.getEncoder().encodeToString(bytes));
    }

    public List<String> listCustomVoices() {
        try {
            List<String> voices = restClient.get()
                    .uri(openVoiceUrl + "/voices")
                    .retrieve()
                    .body(new ParameterizedTypeReference<>() {});
            return voices != null ? voices : List.of();
        } catch (Exception e) {
            log.warn("Could not list OpenVoice voices at {}: {}", openVoiceUrl, e.getMessage());
            return List.of();
        }
    }

    public Map<String, Object> uploadCustomVoice(String name, byte[] audioBytes, String filename) {
        MultiValueMap<String, Object> body = new LinkedMultiValueMap<>();
        body.add("name", name);
        body.add("file", new ByteArrayResource(audioBytes) {
            @Override
            public String getFilename() {
                return filename != null ? filename : "sample.wav";
            }
        });

        return restClient.post()
                .uri(openVoiceUrl + "/voices")
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(body)
                .retrieve()
                .body(new ParameterizedTypeReference<>() {});
    }

    public void deleteCustomVoice(String name) {
        restClient.delete()
                .uri(openVoiceUrl + "/voices/" + name)
                .retrieve()
                .toBodilessEntity();
    }
}
