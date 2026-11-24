# SirenAlert

**SirenAlert: Real-Time Emergency Vehicle Siren Detection for Hearing-Impaired and Headphone Users Using Deep Learning on Mel-Spectrograms**

### Datasets
- **Primary (Train / Val / Test — 70 / 15 / 15):** [Emergency Vehicle Siren Sounds (Kaggle)](https://www.kaggle.com/datasets/vishnu0399/emergency-vehicle-siren-sounds) — 600 × 3s WAV clips across 3 classes (`ambulance`, `firetruck`, `traffic`).
- **Secondary (External Test Set Only):** [Large-Scale Audio Dataset (Asif et al., 2022)](https://github.com/tabarkarajab/Large-Scale-Audio-dataset) — ~1,800 clips mapped to 2 classes (`siren` vs. `traffic`) for domain-shift evaluation.


## Planned Experiments (E1–E8)

| ID | Variable | Values |
|----|----------|--------|
| E1 | Learning rate | `1e-3`, `1e-4`, `1e-5` |
| E2 | Batch size | `16`, `32`, `64` |
| E3 | Data augmentation | None, Noise + shift, Noise + shift + masking |
| E4 | Optimizer | SGD (m=0.0), SGD (m=0.9), Adam |
| E5 | Architecture | Custom CNN, CRNN, ResNet50, EfficientNetV2-S |
| E6 | Transfer learning | From scratch, Pretrained head only, Full fine-tuning |
| E7 | Training duration | 10, 20, 30 epochs |
| E8 | Regularization | Dropout `0 / 0.3 / 0.5`, Weight decay `0 / 1e-4` |
