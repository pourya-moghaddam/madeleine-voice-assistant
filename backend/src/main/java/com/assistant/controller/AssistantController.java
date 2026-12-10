package com.assistant.controller;

import com.assistant.dto.ChatRequest;
import com.assistant.dto.ChatResponse;
import com.assistant.model.AssistantSettings;
import com.assistant.service.AssistantBrainService;
import com.assistant.service.SettingsService;
import com.assistant.service.SpeechService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.Map;
import java.util.concurrent.CompletableFuture;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
public class AssistantController {

    private final AssistantBrainService brainService;
    private final SpeechService speechService;
    private final SettingsService settingsService;

    @PostMapping("/chat")
    public ChatResponse chat(@Valid @RequestBody ChatRequest request) {
        return brainService.handleText(
                request.getMessage(),
                request.getConfirmToken(),
                request.isIncludeAudio(),
                "TEXT",
                request.getSessionId()
        );
    }

    @PostMapping(value = "/chat/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter chatStream(@Valid @RequestBody ChatRequest request) {
        SseEmitter emitter = new SseEmitter(180_000L);
        CompletableFuture.runAsync(() -> {
            try {
                ChatResponse finalResponse = brainService.handleTextStream(
                        request.getMessage(),
                        request.getConfirmToken(),
                        request.isIncludeAudio(),
                        "TEXT",
                        request.getSessionId(),
                        delta -> {
                            try {
                                emitter.send(SseEmitter.event()
                                        .name("token")
                                        .data(Map.of("text", delta), MediaType.APPLICATION_JSON));
                            } catch (IOException ignored) {
                            }
                        },
                        (sentenceText, audioBase64) -> {
                            try {
                                emitter.send(SseEmitter.event()
                                        .name("sentence_audio")
                                        .data(Map.of("text", sentenceText, "audioBase64", audioBase64), MediaType.APPLICATION_JSON));
                            } catch (IOException ignored) {
                            }
                        }
                );
                emitter.send(SseEmitter.event()
                        .name("done")
                        .data(finalResponse, MediaType.APPLICATION_JSON));
                emitter.complete();
            } catch (Exception e) {
                try {
                    emitter.send(SseEmitter.event()
                            .name("error")
                            .data(Map.of("message", e.getMessage() != null ? e.getMessage() : "Stream failed"), MediaType.APPLICATION_JSON));
                } catch (IOException ignored) {
                }
                emitter.completeWithError(e);
            }
        });
        return emitter;
    }

    @PostMapping(value = "/voice", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ChatResponse voice(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "confirmToken", required = false) String confirmToken,
            @RequestParam(value = "sessionId", required = false) String sessionId) throws IOException {
        AssistantSettings settings = settingsService.getSettings();
        SpeechService.TranscriptionResult stt = speechService.transcribeWithLanguage(
                file.getBytes(),
                file.getOriginalFilename(),
                settings.getLanguage()
        );
        return brainService.handleText(stt.text(), confirmToken, true, "VOICE", sessionId, stt.language());
    }

    @PostMapping("/tts")
    public ResponseEntity<byte[]> tts(@RequestBody Map<String, Object> body) {
        String text = String.valueOf(body.getOrDefault("text", ""));
        AssistantSettings settings = settingsService.getSettings();
        AssistantSettings.TtsEngineType engine = settings.getTtsEngine() != null
                ? settings.getTtsEngine()
                : AssistantSettings.TtsEngineType.PIPER;
        if (body.get("engine") != null) {
            engine = AssistantSettings.TtsEngineType.valueOf(String.valueOf(body.get("engine")).toUpperCase());
        }
        String defaultVoice = engine == AssistantSettings.TtsEngineType.OPENVOICE
                ? settings.getCustomVoice()
                : settings.getTtsVoice();
        String voice = body.get("voice") != null ? String.valueOf(body.get("voice")) : defaultVoice;
        double speed = body.get("speed") instanceof Number n ? n.doubleValue() : settings.getTtsSpeed();
        return speechService.synthesizeForLanguage(text, engine, voice, speed, settings.getLanguage())
                .map(bytes -> ResponseEntity.ok()
                        .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"speech.wav\"")
                        .contentType(MediaType.parseMediaType("audio/wav"))
                        .body(bytes))
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @org.springframework.web.bind.annotation.GetMapping("/voices/custom")
    public java.util.List<String> listCustomVoices() {
        return speechService.listCustomVoices();
    }

    @PostMapping(value = "/voices/custom", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> uploadCustomVoice(
            @RequestParam("name") String name,
            @RequestParam("file") MultipartFile file) throws IOException {
        return speechService.uploadCustomVoice(name, file.getBytes(), file.getOriginalFilename());
    }

    @org.springframework.web.bind.annotation.DeleteMapping("/voices/custom/{name}")
    public ResponseEntity<Void> deleteCustomVoice(@org.springframework.web.bind.annotation.PathVariable String name) {
        speechService.deleteCustomVoice(name);
        return ResponseEntity.noContent().build();
    }
}
