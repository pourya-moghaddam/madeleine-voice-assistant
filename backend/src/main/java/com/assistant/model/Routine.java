package com.assistant.model;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * A named, user-defined automation routine stored in MongoDB.
 * The LLM selects a routine by name and extracts arguments; it never invents arbitrary shell commands.
 */
@Data
@Document(collection = "routines")
public class Routine {

    @Id
    private String id;

    @NotBlank
    @Indexed(unique = true)
    private String name;

    private String description;
    private List<String> triggers = new ArrayList<>();
    private List<RoutineParameter> parameters = new ArrayList<>();
    private List<RoutineStep> steps = new ArrayList<>();
    private boolean requiresConfirmation;
    private boolean enabled = true;
    private Instant createdAt = Instant.now();
    private Instant updatedAt = Instant.now();

    public void setTriggers(List<String> triggers) {
        this.triggers = triggers != null ? triggers : new ArrayList<>();
    }

    public void setParameters(List<RoutineParameter> parameters) {
        this.parameters = parameters != null ? parameters : new ArrayList<>();
    }

    public void setSteps(List<RoutineStep> steps) {
        this.steps = steps != null ? steps : new ArrayList<>();
    }
}
