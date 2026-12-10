package com.assistant.service;

import com.assistant.dto.ChatResponse;
import com.assistant.dto.IntentDecision;
import com.assistant.llm.LlmProvider;
import com.assistant.model.AssistantSettings;
import com.assistant.model.ExecutionLog;
import com.assistant.model.Routine;
import com.assistant.model.RoutineStep;
import com.assistant.model.StepExecutionResult;
import com.assistant.repository.ChatSessionRepository;
import com.assistant.repository.ExecutionLogRepository;
import com.assistant.repository.RoutineRepository;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class AssistantBrainServiceTest {

    @Test
    void confirmationGatePausesAndExecutesOnYes() {
        RoutineRepository routineRepo = mock(RoutineRepository.class);
        ExecutionLogRepository logRepo = mock(ExecutionLogRepository.class);
        SettingsService settingsService = mock(SettingsService.class);
        RoutineExecutorService executorService = mock(RoutineExecutorService.class);
        SpeechService speechService = mock(SpeechService.class);
        LlmProvider geminiProvider = mock(LlmProvider.class);

        AssistantSettings settings = new AssistantSettings();
        settings.setActiveProvider(AssistantSettings.LlmProviderType.GEMINI);
        settings.setTtsEnabled(false);

        Routine dangerous = new Routine();
        dangerous.setId("r-1");
        dangerous.setName("restart_service");
        dangerous.setRequiresConfirmation(true);
        dangerous.setSteps(List.of(RoutineStep.speak("Restarted.")));

        when(settingsService.getSettings()).thenReturn(settings);
        when(routineRepo.findByEnabledTrue()).thenReturn(List.of(dangerous));
        when(routineRepo.findById("r-1")).thenReturn(Optional.of(dangerous));
        when(geminiProvider.getType()).thenReturn(AssistantSettings.LlmProviderType.GEMINI);
        when(geminiProvider.decide("restart docker", List.of(dangerous), settings))
                .thenReturn(new IntentDecision("restart_service", Map.of(), "Restarting docker."));
        StepExecutionResult stepResult = new StepExecutionResult();
        stepResult.setStepIndex(0);
        stepResult.setType(RoutineStep.StepType.SPEAK);
        stepResult.setSuccess(true);
        stepResult.setDetail("Restarted.");

        when(executorService.execute(any(), any(), anyList()))
                .thenReturn(List.of(stepResult));

        AssistantBrainService brain = new AssistantBrainService(
                routineRepo, logRepo, null, settingsService, executorService, speechService, List.of(geminiProvider), 120);

        ChatResponse first = brain.handleText("restart docker", null, false, "TEXT");
        assertTrue(first.isRequiresConfirmation());
        assertNotNull(first.getConfirmToken());
        assertEquals(ExecutionLog.Status.PENDING_CONFIRMATION, first.getStatus());
        verify(executorService, never()).execute(any(), any(), anyList());

        ChatResponse confirmed = brain.handleText("yes", first.getConfirmToken(), false, "TEXT");
        assertFalse(confirmed.isRequiresConfirmation());
        assertEquals(ExecutionLog.Status.SUCCESS, confirmed.getStatus());
        verify(executorService).execute(any(), any(), anyList());
    }

    @Test
    void confirmationGateCancelsOnNo() {
        RoutineRepository routineRepo = mock(RoutineRepository.class);
        ExecutionLogRepository logRepo = mock(ExecutionLogRepository.class);
        SettingsService settingsService = mock(SettingsService.class);
        RoutineExecutorService executorService = mock(RoutineExecutorService.class);
        SpeechService speechService = mock(SpeechService.class);
        LlmProvider geminiProvider = mock(LlmProvider.class);

        AssistantSettings settings = new AssistantSettings();
        settings.setActiveProvider(AssistantSettings.LlmProviderType.GEMINI);
        settings.setTtsEnabled(false);

        Routine dangerous = new Routine();
        dangerous.setId("r-1");
        dangerous.setName("restart_service");
        dangerous.setRequiresConfirmation(true);

        when(settingsService.getSettings()).thenReturn(settings);
        when(routineRepo.findByEnabledTrue()).thenReturn(List.of(dangerous));
        when(geminiProvider.getType()).thenReturn(AssistantSettings.LlmProviderType.GEMINI);
        when(geminiProvider.decide("restart docker", List.of(dangerous), settings))
                .thenReturn(new IntentDecision("restart_service", Map.of(), "Restarting docker."));

        AssistantBrainService brain = new AssistantBrainService(
                routineRepo, logRepo, null, settingsService, executorService, speechService, List.of(geminiProvider), 120);

        ChatResponse first = brain.handleText("restart docker", null, false, "TEXT");
        ChatResponse cancelled = brain.handleText("no", first.getConfirmToken(), false, "TEXT");

        assertEquals(ExecutionLog.Status.CANCELLED, cancelled.getStatus());
        verify(executorService, never()).execute(any(), any(), anyList());
    }
}
