# Third-party asset notices

## Free Low-Poly Characters (CC0)

ShortsForge uses two GLB character assets from the Free Low-Poly Characters sample pack by Vuena:

- `blocky_01_hero.glb`
- `blocky_03_knight.glb`
- `blocky_05_wizard.glb`
- `blocky_06_pirate.glb`
- `blocky_07_astronaut.glb`
- `blocky_08_robot.glb`
- `blocky_09_zombie.glb`
- `blocky_19_princess.glb`

Source: https://github.com/Vuena/free-low-poly-characters-cc0

The author dedicates the sample files to the public domain under CC0 1.0 Universal. Commercial use, modification, and redistribution are permitted without attribution. The notice is retained here for provenance.

License text: https://creativecommons.org/publicdomain/zero/1.0/legalcode

The CC0 dedication applies only to the files in that repository, not to any separate paid pack or third-party material.


## Piper neural text-to-speech engine

The optional cloud workflow installs Piper at run time with the piper-tts Python package. Piper is distributed under GPL-3.0. The package is installed in the ephemeral GitHub Actions runner; it is not vendored into this repository.

Source: https://github.com/OHF-Voice/piper1-gpl
License: https://github.com/OHF-Voice/piper1-gpl/blob/main/LICENSE.md

## English voice model — Lessac (medium)

The cloud workflow downloads the en_US-lessac-medium Piper model and its JSON configuration at run time from the rhasspy/piper-voices repository. The voice repository lists the model under the MIT license. The model card identifies the Lessac Blizzard 2013 speech dataset; review the upstream model card and dataset terms before redistribution or other use.

Model source: https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/lessac/medium
Model card: https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/lessac/medium/MODEL_CARD
Repository license: MIT

## Turkish voice model — Ilkiz (medium)

The cloud workflow downloads the Turkish Ilkiz Piper model and its JSON configuration at run time from ilkeraktuna/piper-tts-tr-ilkiz-medium. The upstream model card declares the model repository license as MIT.

Model source: https://huggingface.co/ilkeraktuna/piper-tts-tr-ilkiz-medium
License: MIT

The voice models are synthetic speech models. ShortsForge does not clone a user's voice or claim that synthetic narration is a real human recording. Upstream model licenses and terms remain applicable and may change; users should review the upstream model cards before redistributing model files.


## Qwen3-1.7B language model

The optional cloud script generator downloads the official Qwen3-1.7B GGUF Q8_0 model from the Qwen Hugging Face organization at run time. The model is distributed under the Apache License 2.0. It is not committed to this repository.

Model source: https://huggingface.co/Qwen/Qwen3-1.7B-GGUF
Model card and license: https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/blob/main/LICENSE
Quantized file: Qwen3-1.7B-Q8_0.gguf

The model runs locally on the ephemeral cloud runner through llama.cpp/llama-cpp-python. Qwen3 supports Turkish and English among its listed 119 languages and dialects. It is a small model and generated scripts may need human review; it does not guarantee accuracy, originality in every detail, or audience performance.
