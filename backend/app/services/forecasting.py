from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd
import torch
from torch import nn


def create_sequences(values: np.ndarray, seq_length: int = 30):
    if len(values) <= seq_length:
        raise ValueError("Sequence length exceeds available observations.")
    X, y = [], []
    for i in range(len(values) - seq_length):
        X.append(values[i : i + seq_length])
        y.append(values[i + seq_length])
    return np.asarray(X, dtype=np.float32), np.asarray(y, dtype=np.float32)


class SimpleLSTM(nn.Module):
    def __init__(self, input_size: int = 1, hidden_size: int = 32):
        super().__init__()
        self.lstm = nn.LSTM(input_size, hidden_size, batch_first=True)
        self.linear = nn.Linear(hidden_size, 1)

    def forward(self, x):
        out, _ = self.lstm(x)
        return self.linear(out[:, -1, :])


def train_lstm_forecast(series: pd.Series, seq_length: int = 30, epochs: int = 10) -> dict:
    values = pd.to_numeric(series, errors="coerce").dropna().to_numpy(dtype=np.float32)
    if len(values) < seq_length + 5:
        raise ValueError("Insufficient observations to train the LSTM model.")

    X, y = create_sequences(values, seq_length)
    split = int(len(X) * 0.8)
    X_train, X_val = X[:split], X[split:]
    y_train, y_val = y[:split], y[split:]

    model = SimpleLSTM(input_size=1, hidden_size=32)
    optimizer = torch.optim.Adam(model.parameters(), lr=0.01)
    loss_fn = nn.MSELoss()

    for _ in range(epochs):
        model.train()
        pred = model(torch.tensor(X_train.reshape(-1, seq_length, 1)))
        loss = loss_fn(pred.squeeze(-1), torch.tensor(y_train))
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()

    model.eval()
    with torch.no_grad():
        train_pred = model(torch.tensor(X_train.reshape(-1, seq_length, 1))).squeeze(-1).numpy()
        val_pred = model(torch.tensor(X_val.reshape(-1, seq_length, 1))).squeeze(-1).numpy()

    def rmse(actual, predicted):
        return float(np.sqrt(np.mean((actual - predicted) ** 2)))

    train_mae = float(np.mean(np.abs(y_train - train_pred)))
    val_mae = float(np.mean(np.abs(y_val - val_pred)))
    result = {
        "model": "lstm",
        "sequence_length": seq_length,
        "train_mae": train_mae,
        "val_mae": val_mae,
        "train_rmse": rmse(y_train, train_pred),
        "val_rmse": rmse(y_val, val_pred),
    }
    return result
