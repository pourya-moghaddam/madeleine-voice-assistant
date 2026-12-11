package com.assistant.service;

import com.assistant.dto.ChatResponse;
import com.assistant.dto.IntentDecision;
import com.assistant.llm.LlmProvider;
import com.assistant.model.AssistantSettings;
import com.assistant.model.ChatSession;
import com.assistant.model.ExecutionLog;
import com.assistant.model.PendingConfirmation;
import com.assistant.model.Routine;
import com.assistant.model.StepExecutionResult;
import com.assistant.repository.ChatSessionRepository;
import com.assistant.repository.ExecutionLogRepository;
import com.assistant.repository.RoutineRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BiConsumer;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class AssistantBrainService {

    private static final Set<String> AFFIRMATIVE = Set.of("yes", "y", "confirm", "do it", "proceed", "sure", "ok", "okay");
    private static final Set<String> NEGATIVE = Set.of("no", "n", "cancel", "abort", "stop", "nevermind", "never mind");

    private final RoutineRepository routineRepository;
    private final ExecutionLogRepository logRepository;
    private final ChatSessionRepository sessionRepository;
    private final SettingsService settingsService;
    private final RoutineExecutorService executorService;
    private final SpeechService speechService;
    private final Map<AssistantSettings.LlmProviderType, LlmProvider> providers;
    private final long confirmationTtlSeconds;

    @Autowired(required = false)
    private MemoryService memoryService;

    private final Map<String, PendingConfirmation> pendingConfirmations = new ConcurrentHashMap<>();

    public AssistantBrainService(
            RoutineRepository routineRepository,
            ExecutionLogRepository logRepository,
            ChatSessionRepository sessionRepository,
            SettingsService settingsService,
            RoutineExecutorService executorService,
            SpeechService speechService,
            List<LlmProvider> providerList,
            @Value("${assistant.execution.confirmation-ttl-seconds:120}") long confirmationTtlSeconds) {
        this.routineRepository = routineRepository;
        this.logRepository = logRepository;
        this.sessionRepository = sessionRepository;
        this.settingsService = settingsService;
        this.executorService = executorService;
        this.speechService = speechService;
        this.providers = providerList.stream()
                .collect(Collectors.toMap(LlmProvider::getType, Function.identity()));
        this.confirmationTtlSeconds = confirmationTtlSeconds;
    }

    private void persistExtractedMemory(IntentDecision decision, AssistantSettings settings) {
        if (memoryService == null || decision == null) return;
        String mem = decision.getMemory();
        if (mem != null && !mem.isBlank()) {
            try {
                String activeId = settings != null ? settings.getActiveCharacterId() : null;
                boolean immersive = false;
                if (settings != null && settings.getCharacterConfigs() != null && activeId != null) {
                    var cfg = settings.getCharacterConfigs().get(activeId);
                    immersive = cfg != null && cfg.getBehaviorMode() == AssistantSettings.CharacterBehaviorMode.IMMERSIVE;
                }
                memoryService.saveMemory(
                        mem,
                        immersive ? "relationship" : "fact",
                        immersive ? activeId : null
                );
            } catch (Exception ignored) {
                // Non-fatal: never fail a chat turn if memory persistence fails
            }
        }
    }

    public ChatResponse handleText(String message, String confirmToken, boolean includeAudio, String source) {
        return handleText(message, confirmToken, includeAudio, source, null);
    }

    public ChatResponse handleText(String message, String confirmToken, boolean includeAudio, String source, String sessionId) {
        return handleText(message, confirmToken, includeAudio, source, sessionId, null);
    }

    public ChatResponse handleText(
            String message,
            String confirmToken,
            boolean includeAudio,
            String source,
            String sessionId,
            String detectedLanguage) {
        String trimmed = message != null ? message.trim() : "";
        ChatResponse response = processTurn(trimmed, confirmToken, includeAudio, source, detectedLanguage);
        persistToSession(sessionId, trimmed, source, response);
        return response;
    }

    public ChatResponse handleTextStream(
            String message,
            String confirmToken,
            boolean includeAudio,
            String source,
            String sessionId,
            Consumer<String> onToken,
            BiConsumer<String, String> onSentenceAudio) {
        long start = System.currentTimeMillis();
        String trimmed = message != null ? message.trim() : "";

        if (confirmToken != null && !confirmToken.isBlank()) {
            PendingConfirmation pending = pendingConfirmations.remove(confirmToken);
            if (pending != null && !pending.isExpired()) {
                ChatResponse response = resolvePendingConfirmation(pending, trimmed, includeAudio, source, start);
                if (response.getReply() != null && !response.getReply().isEmpty()) {
                    onToken.accept(response.getReply());
                }
                persistToSession(sessionId, trimmed, source, response);
                return response;
            }
        }

        AssistantSettings settings = settingsService.getSettings();
        List<Routine> enabledRoutines = routineRepository.findByEnabledTrue();
        LlmProvider provider = providers.get(settings.getActiveProvider());
        if (provider == null) {
            throw new IllegalStateException("Unsupported LLM provider: " + settings.getActiveProvider());
        }

        StringBuilder sentenceBuf = new StringBuilder();
        AtomicBoolean streamedAnyAudio = new AtomicBoolean(false);

        IntentDecision decision = provider.streamDecide(trimmed, enabledRoutines, settings, delta -> {
            onToken.accept(delta);
            if (!includeAudio || !settings.isTtsEnabled()) return;
            sentenceBuf.append(delta);
            String ready = popReadySentence(sentenceBuf);
            if (ready != null) {
                synthesizeAndEmitSentence(ready, settings, streamedAnyAudio, onSentenceAudio);
            }
        });
        persistExtractedMemory(decision, settings);

        ChatResponse response;
        if (decision.getRoutineName() == null) {
            String leftover = sentenceBuf.toString().trim();
            if (includeAudio && settings.isTtsEnabled() && !leftover.isEmpty()) {
                synthesizeAndEmitSentence(leftover, settings, streamedAnyAudio, onSentenceAudio);
            }
            boolean attachFullAudio = includeAudio && !streamedAnyAudio.get();
            response = buildAndLogConversational(trimmed, decision.getReply(), attachFullAudio, source, settings, start);
        } else {
            Optional<Routine> matchedOpt = enabledRoutines.stream()
                    .filter(r -> r.getName().equalsIgnoreCase(decision.getRoutineName()))
                    .findFirst();
            if (matchedOpt.isEmpty()) {
                response = buildAndLogConversational(
                        trimmed,
                        "I matched an unknown routine (" + decision.getRoutineName() + "), so I didn't run anything.",
                        includeAudio && !streamedAnyAudio.get(),
                        source,
                        settings,
                        start
                );
            } else {
                Routine routine = matchedOpt.get();
                if (routine.isRequiresConfirmation()) {
                    String token = UUID.randomUUID().toString();
                    PendingConfirmation pending = new PendingConfirmation(
                            token,
                            routine.getId(),
                            routine.getName(),
                            decision.getArgs(),
                            trimmed,
                            Instant.now().plusSeconds(confirmationTtlSeconds)
                    );
                    pendingConfirmations.put(token, pending);

                    String prompt = "Are you sure you want to run \"" + routine.getName() + "\"? Reply yes to confirm or no to cancel.";
                    ExecutionLog logEntry = new ExecutionLog();
                    logEntry.setSource(source);
                    logEntry.setTranscript(trimmed);
                    logEntry.setMatchedRoutineId(routine.getId());
                    logEntry.setMatchedRoutineName(routine.getName());
                    logEntry.setExtractedArgs(decision.getArgs());
                    logEntry.setStatus(ExecutionLog.Status.PENDING_CONFIRMATION);
                    logEntry.setAssistantReply(prompt);
                    logEntry.setDurationMs(System.currentTimeMillis() - start);
                    logRepository.save(logEntry);

                    response = new ChatResponse();
                    response.setTranscript(trimmed);
                    response.setReply(prompt);
                    response.setMatchedRoutine(routine.getName());
                    response.setExtractedArgs(decision.getArgs());
                    response.setStatus(ExecutionLog.Status.PENDING_CONFIRMATION);
                    response.setRequiresConfirmation(true);
                    response.setConfirmToken(token);
                    response.setDurationMs(logEntry.getDurationMs());
                    attachAudioIfRequested(response, prompt, includeAudio && !streamedAnyAudio.get(), settings);
                } else {
                    response = executeAndLogRoutine(
                            routine,
                            decision.getArgs(),
                            decision.getReply(),
                            trimmed,
                            includeAudio && !streamedAnyAudio.get(),
                            source,
                            settings,
                            start
                    );
                }
            }
        }

        persistToSession(sessionId, trimmed, source, response);
        return response;
    }

    private String popReadySentence(StringBuilder buf) {
        if (buf.length() < 16) return null;
        for (int i = 12; i < buf.length(); i++) {
            char c = buf.charAt(i);
            boolean isEndPunct = (c == '.' || c == '!' || c == '?');
            boolean nextIsSpaceOrEnd = (i + 1 < buf.length() && Character.isWhitespace(buf.charAt(i + 1)));
            if ((isEndPunct && nextIsSpaceOrEnd) || c == '\n') {
                String sentence = buf.substring(0, i + 1).trim();
                buf.delete(0, i + 1);
                if (!sentence.isEmpty()) {
                    return sentence;
                }
            }
        }
        return null;
    }

    private void synthesizeAndEmitSentence(
            String text,
            AssistantSettings settings,
            AtomicBoolean streamedAnyAudio,
            BiConsumer<String, String> onSentenceAudio) {
        speechService.synthesizeBase64ForLanguage(text, settings, null)
                .ifPresent(b64 -> {
                    streamedAnyAudio.set(true);
                    onSentenceAudio.accept(text, b64);
                });
    }

    private ChatResponse processTurn(
            String trimmed,
            String confirmToken,
            boolean includeAudio,
            String source,
            String detectedLanguage) {
        long start = System.currentTimeMillis();

        // 1. Check if this is a confirmation or cancellation of a pending destructive routine
        if (confirmToken != null && !confirmToken.isBlank()) {
            PendingConfirmation pending = pendingConfirmations.remove(confirmToken);
            if (pending != null && !pending.isExpired()) {
                return resolvePendingConfirmation(pending, trimmed, includeAudio, source, start);
            }
        }

        // 2. Normal LLM intent routing against enabled routines
        AssistantSettings settings = settingsService.getSettings();
        List<Routine> enabledRoutines = routineRepository.findByEnabledTrue();

        LlmProvider provider = providers.get(settings.getActiveProvider());
        if (provider == null) {
            throw new IllegalStateException("Unsupported LLM provider: " + settings.getActiveProvider());
        }

        IntentDecision decision = provider.decide(trimmed, enabledRoutines, settings, detectedLanguage);
        persistExtractedMemory(decision, settings);

        if (decision.getRoutineName() == null) {
            return buildAndLogConversational(trimmed, decision.getReply(), includeAudio, source, settings, start);
        }

        Optional<Routine> matchedOpt = enabledRoutines.stream()
                .filter(r -> r.getName().equalsIgnoreCase(decision.getRoutineName()))
                .findFirst();

        if (matchedOpt.isEmpty()) {
            return buildAndLogConversational(
                    trimmed,
                    "I matched an unknown routine (" + decision.getRoutineName() + "), so I didn't run anything.",
                    includeAudio,
                    source,
                    settings,
                    start
            );
        }

        Routine routine = matchedOpt.get();

        // 3. Confirmation gate for destructive routines
        if (routine.isRequiresConfirmation()) {
            String token = UUID.randomUUID().toString();
            PendingConfirmation pending = new PendingConfirmation(
                    token,
                    routine.getId(),
                    routine.getName(),
                    decision.getArgs(),
                    trimmed,
                    Instant.now().plusSeconds(confirmationTtlSeconds)
            );
            pendingConfirmations.put(token, pending);

            String prompt = "Are you sure you want to run \"" + routine.getName() + "\"? Reply yes to confirm or no to cancel.";
            ExecutionLog logEntry = new ExecutionLog();
            logEntry.setSource(source);
            logEntry.setTranscript(trimmed);
            logEntry.setMatchedRoutineId(routine.getId());
            logEntry.setMatchedRoutineName(routine.getName());
            logEntry.setExtractedArgs(decision.getArgs());
            logEntry.setStatus(ExecutionLog.Status.PENDING_CONFIRMATION);
            logEntry.setAssistantReply(prompt);
            logEntry.setDurationMs(System.currentTimeMillis() - start);
            logRepository.save(logEntry);

            ChatResponse response = new ChatResponse();
            response.setTranscript(trimmed);
            response.setReply(prompt);
            response.setMatchedRoutine(routine.getName());
            response.setExtractedArgs(decision.getArgs());
            response.setStatus(ExecutionLog.Status.PENDING_CONFIRMATION);
            response.setRequiresConfirmation(true);
            response.setConfirmToken(token);
            response.setDurationMs(logEntry.getDurationMs());
            attachAudioIfRequested(response, prompt, includeAudio, settings);
            return response;
        }

        // 4. Execute routine immediately
        return executeAndLogRoutine(routine, decision.getArgs(), decision.getReply(), trimmed, includeAudio, source, settings, start);
    }

    private ChatResponse resolvePendingConfirmation(
            PendingConfirmation pending,
            String userReply,
            boolean includeAudio,
            String source,
            long start) {
        AssistantSettings settings = settingsService.getSettings();
        String normalized = userReply.toLowerCase();

        if (NEGATIVE.contains(normalized)) {
            String reply = "Cancelled " + pending.getRoutineName() + ".";
            ExecutionLog logEntry = new ExecutionLog();
            logEntry.setSource(source);
            logEntry.setTranscript(userReply);
            logEntry.setMatchedRoutineId(pending.getRoutineId());
            logEntry.setMatchedRoutineName(pending.getRoutineName());
            logEntry.setExtractedArgs(pending.getArgs());
            logEntry.setStatus(ExecutionLog.Status.CANCELLED);
            logEntry.setAssistantReply(reply);
            logEntry.setDurationMs(System.currentTimeMillis() - start);
            logRepository.save(logEntry);

            ChatResponse response = new ChatResponse();
            response.setTranscript(userReply);
            response.setReply(reply);
            response.setMatchedRoutine(pending.getRoutineName());
            response.setStatus(ExecutionLog.Status.CANCELLED);
            response.setDurationMs(logEntry.getDurationMs());
            attachAudioIfRequested(response, reply, includeAudio, settings);
            return response;
        }

        if (AFFIRMATIVE.contains(normalized)) {
            Routine routine = routineRepository.findById(pending.getRoutineId())
                    .orElseThrow(() -> new IllegalStateException("Routine no longer exists: " + pending.getRoutineName()));
            return executeAndLogRoutine(
                    routine,
                    pending.getArgs(),
                    "Confirmed. Running " + routine.getName() + ".",
                    pending.getOriginalTranscript(),
                    includeAudio,
                    source,
                    settings,
                    start
            );
        }

        // Re-park confirmation if unclear
        pendingConfirmations.put(pending.getToken(), pending);
        String reply = "Please say yes to confirm or no to cancel " + pending.getRoutineName() + ".";
        ChatResponse response = new ChatResponse();
        response.setTranscript(userReply);
        response.setReply(reply);
        response.setMatchedRoutine(pending.getRoutineName());
        response.setStatus(ExecutionLog.Status.PENDING_CONFIRMATION);
        response.setRequiresConfirmation(true);
        response.setConfirmToken(pending.getToken());
        response.setDurationMs(System.currentTimeMillis() - start);
        attachAudioIfRequested(response, reply, includeAudio, settings);
        return response;
    }

    private ChatResponse executeAndLogRoutine(
            Routine routine,
            Map<String, String> args,
            String llmReply,
            String transcript,
            boolean includeAudio,
            String source,
            AssistantSettings settings,
            long start) {
        List<String> spokenOutputs = new ArrayList<>();
        List<StepExecutionResult> stepResults = executorService.execute(routine, args, spokenOutputs);
        boolean allSucceeded = stepResults.stream().allMatch(StepExecutionResult::isSuccess);

        String finalReply = !spokenOutputs.isEmpty()
                ? String.join(" ", spokenOutputs)
                : (llmReply != null && !llmReply.isBlank() ? llmReply : "Completed " + routine.getName() + ".");

        if (!allSucceeded) {
            finalReply = "Routine " + routine.getName() + " encountered an error.";
        }

        long durationMs = System.currentTimeMillis() - start;

        ExecutionLog logEntry = new ExecutionLog();
        logEntry.setSource(source);
        logEntry.setTranscript(transcript);
        logEntry.setMatchedRoutineId(routine.getId());
        logEntry.setMatchedRoutineName(routine.getName());
        logEntry.setExtractedArgs(args);
        logEntry.setStatus(allSucceeded ? ExecutionLog.Status.SUCCESS : ExecutionLog.Status.FAILED);
        logEntry.setStepResults(stepResults);
        logEntry.setAssistantReply(finalReply);
        logEntry.setDurationMs(durationMs);
        logRepository.save(logEntry);

        ChatResponse response = new ChatResponse();
        response.setTranscript(transcript);
        response.setReply(finalReply);
        response.setMatchedRoutine(routine.getName());
        response.setExtractedArgs(args);
        response.setStatus(logEntry.getStatus());
        response.setStepResults(stepResults);
        response.setDurationMs(durationMs);
        attachAudioIfRequested(response, finalReply, includeAudio, settings);
        return response;
    }

    private ChatResponse buildAndLogConversational(
            String transcript,
            String reply,
            boolean includeAudio,
            String source,
            AssistantSettings settings,
            long start) {
        long durationMs = System.currentTimeMillis() - start;

        ExecutionLog logEntry = new ExecutionLog();
        logEntry.setSource(source);
        logEntry.setTranscript(transcript);
        logEntry.setStatus(ExecutionLog.Status.CONVERSATIONAL);
        logEntry.setAssistantReply(reply);
        logEntry.setDurationMs(durationMs);
        logRepository.save(logEntry);

        ChatResponse response = new ChatResponse();
        response.setTranscript(transcript);
        response.setReply(reply);
        response.setStatus(ExecutionLog.Status.CONVERSATIONAL);
        response.setDurationMs(durationMs);
        attachAudioIfRequested(response, reply, includeAudio, settings);
        return response;
    }

    private void attachAudioIfRequested(
            ChatResponse response,
            String text,
            boolean includeAudio,
            AssistantSettings settings) {
        if (includeAudio && settings.isTtsEnabled()) {
            speechService.synthesizeBase64ForLanguage(text, settings, null)
                    .ifPresent(response::setAudioBase64);
        }
    }

    private void persistToSession(String sessionId, String userText, String source, ChatResponse response) {
        if (sessionRepository == null) {
            return;
        }
        ChatSession session = (sessionId != null && !sessionId.isBlank())
                ? sessionRepository.findById(sessionId).orElseGet(ChatSession::new)
                : new ChatSession();

        if ((session.getTitle() == null || session.getTitle().equals("New Chat")) && !userText.isBlank()) {
            String title = userText.length() > 48 ? userText.substring(0, 48).trim() + "..." : userText;
            session.setTitle(title);
        }

        ChatSession.ChatMessageEntry userEntry = new ChatSession.ChatMessageEntry();
        userEntry.setId(UUID.randomUUID().toString());
        userEntry.setRole("user");
        userEntry.setText(userText);
        userEntry.setSource(source);

        ChatSession.ChatMessageEntry assistantEntry = new ChatSession.ChatMessageEntry();
        assistantEntry.setId(UUID.randomUUID().toString());
        assistantEntry.setRole("assistant");
        assistantEntry.setText(response.getReply());
        assistantEntry.setMatchedRoutine(response.getMatchedRoutine());
        assistantEntry.setStatus(response.getStatus());
        assistantEntry.setExtractedArgs(response.getExtractedArgs());
        assistantEntry.setStepResults(response.getStepResults());
        assistantEntry.setDurationMs(response.getDurationMs());

        session.getMessages().add(userEntry);
        session.getMessages().add(assistantEntry);
        session.setUpdatedAt(Instant.now());

        ChatSession saved = sessionRepository.save(session);
        if (saved != null) {
            response.setSessionId(saved.getId());
        }
    }
}
