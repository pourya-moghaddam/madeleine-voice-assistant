package com.assistant.service;

import com.assistant.model.Routine;
import com.assistant.model.RoutineParameter;
import com.assistant.model.RoutineStep;
import com.assistant.model.StepExecutionResult;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class RoutineExecutorService {

    private static final Pattern PLACEHOLDER_PATTERN = Pattern.compile("\\{\\{([a-zA-Z0-9_.-]+)}}");

    private final RestClient restClient;
    private final boolean allowShell;
    private final int shellTimeoutSeconds;

    public RoutineExecutorService(
            RestClient.Builder restClientBuilder,
            @Value("${assistant.execution.allow-shell:true}") boolean allowShell,
            @Value("${assistant.execution.shell-timeout-seconds:30}") int shellTimeoutSeconds) {
        this.restClient = restClientBuilder.build();
        this.allowShell = allowShell;
        this.shellTimeoutSeconds = shellTimeoutSeconds;
    }

    public List<StepExecutionResult> execute(Routine routine, Map<String, String> extractedArgs, List<String> spokenOutputs) {
        Map<String, String> resolvedArgs = resolveArgs(routine, extractedArgs);
        List<StepExecutionResult> results = new ArrayList<>();

        List<RoutineStep> steps = routine.getSteps();
        for (int i = 0; i < steps.size(); i++) {
            RoutineStep step = steps.get(i);
            StepExecutionResult result = executeStep(i, step, resolvedArgs, spokenOutputs);
            results.add(result);
            if (!result.isSuccess()) {
                break;
            }
        }
        return results;
    }

    Map<String, String> resolveArgs(Routine routine, Map<String, String> extractedArgs) {
        Map<String, String> resolved = new HashMap<>();
        if (routine.getParameters() != null) {
            for (RoutineParameter param : routine.getParameters()) {
                String value = extractedArgs != null ? extractedArgs.get(param.getName()) : null;
                if ((value == null || value.isBlank()) && param.getDefaultValue() != null) {
                    value = param.getDefaultValue();
                }
                if (value != null) {
                    resolved.put(param.getName(), value);
                }
            }
        }
        if (extractedArgs != null) {
            extractedArgs.forEach(resolved::putIfAbsent);
        }
        return resolved;
    }

    public String interpolate(String template, Map<String, String> args, boolean shellEscape) {
        if (template == null) {
            return "";
        }
        Matcher matcher = PLACEHOLDER_PATTERN.matcher(template);
        StringBuilder sb = new StringBuilder();
        while (matcher.find()) {
            String key = matcher.group(1);
            String value = args.getOrDefault(key, "");
            if (shellEscape) {
                value = shellQuote(value);
            }
            matcher.appendReplacement(sb, Matcher.quoteReplacement(value));
        }
        matcher.appendTail(sb);
        return sb.toString();
    }

    /**
     * Wraps a value in single quotes and escapes embedded single quotes for safe POSIX sh interpolation.
     */
    static String shellQuote(String value) {
        if (value == null) {
            return "''";
        }
        return "'" + value.replace("'", "'\"'\"'") + "'";
    }

    private StepExecutionResult executeStep(
            int index,
            RoutineStep step,
            Map<String, String> args,
            List<String> spokenOutputs) {
        long start = System.currentTimeMillis();
        StepExecutionResult result = new StepExecutionResult();
        result.setStepIndex(index);
        result.setType(step.getType());

        try {
            switch (step.getType()) {
                case SHELL -> runShellStep(step, args, result);
                case OPEN_URL -> runOpenUrlStep(step, args, result);
                case WAIT -> runWaitStep(step, result);
                case SPEAK -> {
                    String text = interpolate(step.getText(), args, false);
                    spokenOutputs.add(text);
                    result.setSuccess(true);
                    result.setDetail("Speak: " + text);
                }
                case HTTP -> runHttpStep(step, args, result);
                case HOST_ACTION -> runHostActionStep(step, args, result);
            }
        } catch (Exception e) {
            result.setSuccess(false);
            result.setStderr(e.getMessage());
            result.setDetail("Step failed: " + e.getMessage());
        }

        result.setDurationMs(System.currentTimeMillis() - start);
        return result;
    }

    private void runShellStep(RoutineStep step, Map<String, String> args, StepExecutionResult result) throws Exception {
        if (!allowShell) {
            result.setSuccess(false);
            result.setDetail("Shell execution is disabled (assistant.execution.allow-shell=false).");
            return;
        }
        String command = interpolate(step.getCommand(), args, true);
        String shellBin = (new java.io.File("/bin/bash").exists() || new java.io.File("/usr/bin/bash").exists())
                ? "bash"
                : "sh";
        ProcessBuilder pb = new ProcessBuilder(shellBin, "-c", command);
        Process process = pb.start();
        boolean finished = process.waitFor(shellTimeoutSeconds, TimeUnit.SECONDS);
        if (!finished) {
            process.destroyForcibly();
            result.setSuccess(false);
            result.setExitCode(-1);
            result.setStderr("Command timed out after " + shellTimeoutSeconds + "s");
            result.setDetail("Timed out");
            return;
        }
        String stdout = new String(process.getInputStream().readAllBytes(), StandardCharsets.UTF_8).trim();
        String stderr = new String(process.getErrorStream().readAllBytes(), StandardCharsets.UTF_8).trim();
        int exitCode = process.exitValue();
        result.setExitCode(exitCode);
        result.setStdout(stdout);
        result.setStderr(stderr);
        result.setSuccess(exitCode == 0);
        result.setDetail("Executed bash command (exit " + exitCode + ")");
    }

    private void runOpenUrlStep(RoutineStep step, Map<String, String> args, StepExecutionResult result) throws Exception {
        String url = interpolate(step.getUrl(), args, false);
        if (url.isBlank()) {
            result.setSuccess(false);
            result.setDetail("URL is empty");
            return;
        }
        for (String browserCmd : new String[]{"firefox", "xdg-open"}) {
            try {
                ProcessBuilder pb = new ProcessBuilder(browserCmd, url);
                Process process = pb.start();
                boolean finished = process.waitFor(5, TimeUnit.SECONDS);
                result.setSuccess(true);
                result.setStdout(url);
                result.setDetail("Opened URL via " + browserCmd + ": " + url + (finished ? "" : " (detached)"));
                return;
            } catch (java.io.IOException ignored) {
                // Try next browser launcher
            }
        }
        // Headless / Docker container without desktop browser: let the web or desktop client open the URL.
        result.setSuccess(true);
        result.setStdout(url);
        result.setDetail("URL ready for client: " + url);
    }

    private void runWaitStep(RoutineStep step, StepExecutionResult result) throws InterruptedException {
        int seconds = step.getSeconds() != null ? Math.max(0, Math.min(step.getSeconds(), 60)) : 1;
        Thread.sleep(seconds * 1000L);
        result.setSuccess(true);
        result.setDetail("Waited " + seconds + "s");
    }

    private void runHttpStep(RoutineStep step, Map<String, String> args, StepExecutionResult result) {
        String url = interpolate(step.getUrl(), args, false);
        String methodName = step.getMethod() != null ? step.getMethod().toUpperCase() : "GET";
        HttpMethod method = HttpMethod.valueOf(methodName);
        String body = step.getBody() != null ? interpolate(step.getBody(), args, false) : null;

        var spec = restClient.method(method).uri(url);
        if (body != null && !body.isBlank()) {
            spec = spec.contentType(MediaType.APPLICATION_JSON).body(body);
        }
        String responseBody = spec.retrieve().body(String.class);
        result.setSuccess(true);
        result.setStdout(responseBody);
        result.setDetail("HTTP " + methodName + " " + url);
    }

    private void runHostActionStep(RoutineStep step, Map<String, String> args, StepExecutionResult result) {
        String command = interpolate(step.getCommand(), args, false).trim();
        String workspace = step.getWorkspace() != null ? interpolate(step.getWorkspace(), args, false).trim() : "";
        String escapedCommand = command.replace("\\", "\\\\").replace("\"", "\\\"");
        String escapedWorkspace = workspace.replace("\\", "\\\\").replace("\"", "\\\"");
        String json = "{\"command\":\"" + escapedCommand + "\",\"workspace\":\"" + escapedWorkspace + "\"}";
        result.setSuccess(true);
        result.setStdout(json);
        result.setDetail("HOST_ACTION");
    }
}
