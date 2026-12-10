package com.assistant.model;

import lombok.Data;

/**
 * Captures the outcome of executing a single {@link RoutineStep}.
 */
@Data
public class StepExecutionResult {
    private int stepIndex;
    private RoutineStep.StepType type;
    private boolean success;
    private Integer exitCode;
    private String stdout;
    private String stderr;
    private String detail;
    private long durationMs;
}
