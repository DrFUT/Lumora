# ADR-0013: AI Playback Companion as a Future Layer

- **Status:** Accepted as a design boundary; implementation deferred.
- **Scope:** Potential future in-player context and playback assistance.

Lumora separates ordinary external playback from a possible future AI playback companion. The current player adapter launches external PotPlayer playback. The companion would require a distinct playback-engine capability for accurate time position and in-player context; it is not part of the current application.

**Implemented:** an in-process, deterministic recommendation rail uses local media-library genres, viewing progress, and albums to rank library items. It does not make a model/API call.

**Not implemented:** DeepSeek or another LLM integration, conversational Jarvis, AI interpretation of private viewing data, scene understanding, live commentary, and model-generated recommendations.

This ADR records a future extension boundary. It is not evidence that an AI companion or language model is available today.
