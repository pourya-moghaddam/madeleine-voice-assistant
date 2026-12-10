package com.assistant.service;

import com.assistant.model.Routine;
import com.assistant.model.RoutineParameter;
import com.assistant.model.RoutineStep;
import com.assistant.model.StepExecutionResult;
import org.junit.jupiter.api.Test;
import org.springframework.web.client.RestClient;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RoutineExecutorServiceTest {

    private final RoutineExecutorService executor = new RoutineExecutorService(RestClient.builder(), true, 10);

    @Test
    void shellQuoteEscapesSingleQuotesAndMetacharacters() {
        String template = "echo {{msg}}";
        String interpolated = executor.interpolate(template, Map.of("msg", "hello'; rm -rf / #"), true);
        assertEquals("echo 'hello'\"'\"'; rm -rf / #'", interpolated);
    }

    @Test
    void executeResolvesDefaultParameterAndCapturesSpeakOutput() {
        Routine routine = new Routine();
        routine.setName("greet");
        routine.setParameters(List.of(new RoutineParameter("target", "Who to greet", "world", false)));
        routine.setSteps(List.of(RoutineStep.speak("Hello, {{target}}!")));

        List<String> spoken = new ArrayList<>();
        List<StepExecutionResult> results = executor.execute(routine, Map.of(), spoken);

        assertEquals(1, results.size());
        assertTrue(results.get(0).isSuccess());
        assertEquals(List.of("Hello, world!"), spoken);
    }
}
