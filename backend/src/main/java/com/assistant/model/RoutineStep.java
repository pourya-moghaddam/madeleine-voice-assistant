package com.assistant.model;

import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.Map;

/**
 * Polymorphic step inside a {@link Routine}.
 * MongoDB stores only the fields relevant to the chosen {@link StepType}.
 */
@Data
@NoArgsConstructor
public class RoutineStep {

    public enum StepType {
        SHELL,
        OPEN_URL,
        WAIT,
        SPEAK,
        HTTP,
        HOST_ACTION
    }

    private StepType type;
    private String command;
    private String url;
    private String method;
    private Map<String, String> headers;
    private String body;
    private Integer seconds;
    private String text;
    private String workspace;

    public static RoutineStep shell(String command) {
        RoutineStep step = new RoutineStep();
        step.setType(StepType.SHELL);
        step.setCommand(command);
        return step;
    }

    public static RoutineStep openUrl(String url) {
        RoutineStep step = new RoutineStep();
        step.setType(StepType.OPEN_URL);
        step.setUrl(url);
        return step;
    }

    public static RoutineStep waitSeconds(int seconds) {
        RoutineStep step = new RoutineStep();
        step.setType(StepType.WAIT);
        step.setSeconds(seconds);
        return step;
    }

    public static RoutineStep speak(String text) {
        RoutineStep step = new RoutineStep();
        step.setType(StepType.SPEAK);
        step.setText(text);
        return step;
    }

    public static RoutineStep http(String method, String url, String body) {
        RoutineStep step = new RoutineStep();
        step.setType(StepType.HTTP);
        step.setMethod(method);
        step.setUrl(url);
        step.setBody(body);
        return step;
    }

    public static RoutineStep hostAction(String command, String workspace) {
        RoutineStep step = new RoutineStep();
        step.setType(StepType.HOST_ACTION);
        step.setCommand(command);
        step.setWorkspace(workspace);
        return step;
    }
}
