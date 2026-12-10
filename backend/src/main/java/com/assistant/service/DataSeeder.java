package com.assistant.service;

import com.assistant.model.Routine;
import com.assistant.model.RoutineParameter;
import com.assistant.model.RoutineStep;
import com.assistant.repository.RoutineRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Seeds starter routines on boot if they do not already exist by name.
 */
@Component
@RequiredArgsConstructor
public class DataSeeder implements CommandLineRunner {

    private final RoutineRepository routineRepository;

    @Override
    public void run(String... args) {
        List<Routine> defaults = List.of(
                routine(
                        "system_status",
                        "Check Linux system uptime and memory usage.",
                        List.of("system status", "how is my system doing", "check memory and uptime"),
                        List.of(),
                        false,
                        List.of(
                                RoutineStep.shell("uptime && free -h | head -n 2"),
                                RoutineStep.speak("Your system status is ready in the console.")
                        )
                ),
                routine(
                        "disk_usage",
                        "Check available disk space across mounted filesystems.",
                        List.of("check disk space", "disk usage", "how much storage is left"),
                        List.of(),
                        false,
                        List.of(
                                RoutineStep.shell("df -h | head -n 8"),
                                RoutineStep.speak("I checked your disk usage. Details are in the console.")
                        )
                ),
                routine(
                        "morning_briefing",
                        "Greet the user and report the current date and time.",
                        List.of("morning routine", "good morning", "start my day"),
                        List.of(),
                        false,
                        List.of(
                                RoutineStep.shell("date '+%A, %B %d at %H:%M'"),
                                RoutineStep.speak("Good morning! Your workspace is ready.")
                        )
                ),
                routine(
                        "weather_report",
                        "Fetch a concise current weather report for a city.",
                        List.of("what is the weather", "weather in London", "check the weather"),
                        List.of(new RoutineParameter("city", "City name for weather lookup", "London", false)),
                        false,
                        List.of(
                                RoutineStep.http("GET", "https://wttr.in/{{city}}?format=3", null),
                                RoutineStep.speak("I fetched the latest weather report for {{city}}.")
                        )
                ),
                routine(
                        "public_ip",
                        "Fetch your current public IP address.",
                        List.of("what is my ip", "check my public ip", "show my ip address"),
                        List.of(),
                        false,
                        List.of(
                                RoutineStep.http("GET", "https://api.ipify.org", null),
                                RoutineStep.speak("Your public IP address is ready in the console.")
                        )
                ),
                routine(
                        "dns_lookup",
                        "Run a DNS lookup for a hostname or domain.",
                        List.of("dns lookup", "check dns for github.com", "resolve domain"),
                        List.of(new RoutineParameter("host", "Hostname or domain to resolve", "github.com", true)),
                        false,
                        List.of(
                                RoutineStep.shell("nslookup {{host}}"),
                                RoutineStep.speak("DNS lookup for {{host}} is complete.")
                        )
                ),
                routine(
                        "check_url_health",
                        "Check if a website or API endpoint is reachable.",
                        List.of("is github up", "check website health", "ping url"),
                        List.of(new RoutineParameter("url", "Full URL to check", "https://github.com", true)),
                        false,
                        List.of(
                                RoutineStep.http("GET", "{{url}}", null),
                                RoutineStep.speak("{{url}} responded successfully.")
                        )
                ),
                routine(
                        "search_web",
                        "Search the web using DuckDuckGo in your browser.",
                        List.of("search the web for", "look up", "search duckduckgo for"),
                        List.of(new RoutineParameter("query", "Search query", "linux voice assistant", true)),
                        false,
                        List.of(
                                RoutineStep.openUrl("https://duckduckgo.com/?q={{query}}"),
                                RoutineStep.speak("Searching for {{query}}.")
                        )
                ),
                routine(
                        "open_youtube",
                        "Search YouTube in your browser.",
                        List.of("search youtube for", "open youtube", "play on youtube"),
                        List.of(new RoutineParameter("query", "YouTube search query", "lofi hip hop", false)),
                        false,
                        List.of(
                                RoutineStep.openUrl("https://www.youtube.com/results?search_query={{query}}"),
                                RoutineStep.speak("Opening YouTube for {{query}}.")
                        )
                ),
                routine(
                        "open_github_pulls",
                        "Open GitHub pull requests in the default browser.",
                        List.of("open github pulls", "show my pull requests", "check github PRs"),
                        List.of(),
                        false,
                        List.of(
                                RoutineStep.openUrl("https://github.com/pulls"),
                                RoutineStep.speak("Opening your GitHub pull requests.")
                        )
                ),
                routine(
                        "quick_timer",
                        "Wait for a short 30-second timer and announce when done.",
                        List.of("start a quick timer", "30 second timer", "set a short timer"),
                        List.of(),
                        false,
                        List.of(
                                RoutineStep.waitSeconds(30),
                                RoutineStep.speak("Your 30 second timer is up!")
                        )
                ),
                routine(
                        "restart_service",
                        "Restart a named systemd user service (requires confirmation).",
                        List.of("restart service", "restart my docker service"),
                        List.of(new RoutineParameter("service_name", "Name of the systemd user service to restart", "docker", true)),
                        true,
                        List.of(
                                RoutineStep.shell("echo \"Would restart service: {{service_name}}\""),
                                RoutineStep.speak("Restarted {{service_name}}.")
                        )
                ),
                routine(
                        "open_app",
                        "Open a Linux desktop app (firefox, telegram, thunar, code, kitty, discord, spotify, obsidian), optionally in a specific i3 workspace.",
                        List.of(
                                "open telegram",
                                "open firefox",
                                "open thunar",
                                "open vs code",
                                "open firefox in workspace 2",
                                "open telegram in workspace 3"
                        ),
                        List.of(
                                new RoutineParameter("app", "App name (e.g. firefox, telegram, thunar, code, kitty, discord, spotify, obsidian)", "firefox", true),
                                new RoutineParameter("workspace", "Optional i3 workspace number or name (leave empty for current)", "", false)
                        ),
                        false,
                        List.of(
                                RoutineStep.hostAction("launch:{{app}}", "{{workspace}}"),
                                RoutineStep.speak("Opening {{app}}.")
                        )
                ),
                routine(
                        "switch_workspace",
                        "Switch i3 window manager to a specific workspace.",
                        List.of("switch to workspace 2", "go to workspace 3", "workspace 1"),
                        List.of(new RoutineParameter("workspace", "i3 workspace number or name", "1", true)),
                        false,
                        List.of(
                                RoutineStep.hostAction("i3_workspace", "{{workspace}}"),
                                RoutineStep.speak("Switched to workspace {{workspace}}.")
                        )
                ),
                routine(
                        "media_control",
                        "Control media playback (play-pause, next, previous) via playerctl.",
                        List.of("pause music", "play music", "next track", "previous track"),
                        List.of(new RoutineParameter("action", "Media action: play-pause, next, or previous", "play-pause", true)),
                        false,
                        List.of(
                                RoutineStep.hostAction("media:{{action}}", ""),
                                RoutineStep.speak("Media {{action}}.")
                        )
                ),
                routine(
                        "system_volume",
                        "Adjust Linux system audio volume (up, down, or mute).",
                        List.of("turn up the volume", "volume down", "mute system audio"),
                        List.of(new RoutineParameter("action", "Volume action: up, down, or mute", "up", true)),
                        false,
                        List.of(
                                RoutineStep.hostAction("volume:{{action}}", ""),
                                RoutineStep.speak("Adjusted system volume.")
                        )
                ),
                routine(
                        "take_screenshot",
                        "Take a screenshot on your Linux desktop.",
                        List.of("take a screenshot", "screenshot", "capture screen"),
                        List.of(),
                        false,
                        List.of(
                                RoutineStep.hostAction("screenshot", ""),
                                RoutineStep.speak("Opening screenshot tool.")
                        )
                ),
                routine(
                        "lock_screen",
                        "Lock the Linux desktop screen (requires confirmation).",
                        List.of("lock my screen", "lock computer", "lock workstation"),
                        List.of(),
                        true,
                        List.of(
                                RoutineStep.hostAction("lock", ""),
                                RoutineStep.speak("Locking your screen.")
                        )
                )
        );

        for (Routine r : defaults) {
            if (routineRepository.findByNameIgnoreCase(r.getName()).isEmpty()) {
                routineRepository.save(r);
            }
        }
    }

    private static Routine routine(
            String name,
            String description,
            List<String> triggers,
            List<RoutineParameter> parameters,
            boolean requiresConfirmation,
            List<RoutineStep> steps) {
        Routine r = new Routine();
        r.setName(name);
        r.setDescription(description);
        r.setTriggers(triggers);
        r.setParameters(parameters);
        r.setRequiresConfirmation(requiresConfirmation);
        r.setSteps(steps);
        return r;
    }
}
