package com.assistant.controller;

import com.assistant.model.Routine;
import com.assistant.repository.RoutineRepository;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;

@RestController
@RequestMapping("/api/routines")
@RequiredArgsConstructor
public class RoutineController {

    private final RoutineRepository routineRepository;

    @GetMapping
    public List<Routine> listRoutines() {
        return routineRepository.findAll();
    }

    @GetMapping("/{id}")
    public Routine getRoutine(@PathVariable String id) {
        return routineRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Routine not found"));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Routine createRoutine(@Valid @RequestBody Routine routine) {
        routineRepository.findByNameIgnoreCase(routine.getName()).ifPresent(existing -> {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Routine name already exists: " + routine.getName());
        });
        routine.setId(null);
        Instant now = Instant.now();
        routine.setCreatedAt(now);
        routine.setUpdatedAt(now);
        return routineRepository.save(routine);
    }

    @PutMapping("/{id}")
    public Routine updateRoutine(@PathVariable String id, @Valid @RequestBody Routine updated) {
        Routine existing = routineRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Routine not found"));

        routineRepository.findByNameIgnoreCase(updated.getName())
                .filter(other -> !other.getId().equals(id))
                .ifPresent(other -> {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "Routine name already exists: " + updated.getName());
                });

        existing.setName(updated.getName());
        existing.setDescription(updated.getDescription());
        existing.setTriggers(updated.getTriggers());
        existing.setParameters(updated.getParameters());
        existing.setSteps(updated.getSteps());
        existing.setRequiresConfirmation(updated.isRequiresConfirmation());
        existing.setEnabled(updated.isEnabled());
        existing.setUpdatedAt(Instant.now());
        return routineRepository.save(existing);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteRoutine(@PathVariable String id) {
        if (!routineRepository.existsById(id)) {
            return ResponseEntity.notFound().build();
        }
        routineRepository.deleteById(id);
        return ResponseEntity.noContent().build();
    }
}
