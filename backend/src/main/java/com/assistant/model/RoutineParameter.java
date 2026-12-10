package com.assistant.model;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Describes a dynamic parameter ({{name}}) that the LLM can extract from a user's sentence.
 */
@Data
@NoArgsConstructor
@AllArgsConstructor
public class RoutineParameter {
    private String name;
    private String description;
    private String defaultValue;
    private boolean required;
}
