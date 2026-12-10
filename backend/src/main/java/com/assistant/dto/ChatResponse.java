package com.assistant.dto;

import com.assistant.model.ExecutionLog;
import com.assistant.model.StepExecutionResult;
import lombok.Data;

import java.util.List;
import java.util.Map;

@Data
public class ChatResponse {
    private String transcript;
    private String reply;
    private String matchedRoutine;
    private Map<String, String> extractedArgs;
    private ExecutionLog.Status status;
    private boolean requiresConfirmation;
    private String confirmToken;
    private List<StepExecutionResult> stepResults;
    private String audioBase64;
    private long durationMs;
    private String sessionId;
}
