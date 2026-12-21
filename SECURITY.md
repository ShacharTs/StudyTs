# Security policy

## Reporting a problem

StudyTs is a small local app. If you find a security problem, please [open a normal GitHub issue](https://github.com/ShacharTs/StudyTs/issues/new/choose). Say what you found, how to reproduce it, your StudyTs version and your operating system. Please do not paste API keys or personal data.

## Supported versions

Only the latest release is supported.

## How StudyTs handles your data

- Your courses and settings stay on your computer. The local server only listens on `localhost`.
- StudyTs makes no network calls of its own for your content. The exceptions are the AI assistant, which sends your prompt to the AI provider you chose using your own API key, and the update check.
- API keys are stored in an encrypted local vault on your machine.

## Forks and modified versions

If you change the code or run a modified fork, its behavior and safety are your responsibility. Reports should be about the official releases.
