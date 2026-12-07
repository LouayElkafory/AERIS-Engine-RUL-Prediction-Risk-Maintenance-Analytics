from __future__ import annotations

import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
JUPYTER_DATA = ROOT / ".venv" / "share" / "jupyter"
os.environ["JUPYTER_PATH"] = str(JUPYTER_DATA)

import nbformat
from nbclient import NotebookClient
import pandas as pd

from backend.app.ml.pipeline import build_model_features, load_model_artifact
from backend.app.services.model_service import RAW_COLUMNS, artifact_path


NOTEBOOKS = [ROOT / "notebooks" / "CMAPSS_FD001_03_1_RUL_Regression_PRESENTATION.ipynb"]
OUTPUT = ROOT / "executed"
KERNEL_NAME = "aeris-project"
PYTHON = ROOT / ".venv" / "Scripts" / "python.exe"


def main() -> None:
    # Keep retraining tied to the preprocessing contract embedded in the exported artifact.
    # The separate cleaned Phase 2 research notebook explores a different feature selection.
    if not PYTHON.is_file():
        raise FileNotFoundError(f"Project virtual environment not found: {PYTHON}")
    kernel_directory = JUPYTER_DATA / "kernels" / KERNEL_NAME
    kernel_directory.mkdir(parents=True, exist_ok=True)
    (kernel_directory / "kernel.json").write_text(
        json.dumps(
            {
                "argv": [str(PYTHON), "-m", "ipykernel_launcher", "-f", "{connection_file}"],
                "display_name": "Aeris project Python (.venv)",
                "language": "python",
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    artifact = load_model_artifact(artifact_path(ROOT))
    preprocessing = artifact["preprocessing_config"]
    features = list(artifact["feature_names"])
    raw_train = pd.read_csv(ROOT / "data" / "train_FD001.txt", sep=r"\s+", header=None, names=RAW_COLUMNS)
    feature_history = build_model_features(raw_train, features, preprocessing)
    processed = ROOT / "processed"
    processed.mkdir(parents=True, exist_ok=True)
    (processed / "FD001_preprocessing_config.json").write_text(
        json.dumps(preprocessing, indent=2) + "\n",
        encoding="utf-8",
    )
    for split in ("train", "val"):
        units = set(int(unit) for unit in preprocessing[f"{split}_units"])
        snapshot = feature_history[feature_history["unit"].isin(units)]
        snapshot.to_csv(processed / f"FD001_{split}_surv.csv.gz", index=False, compression="gzip")

    OUTPUT.mkdir(parents=True, exist_ok=True)
    for source in NOTEBOOKS:
        notebook = nbformat.read(source, as_version=4)
        client = NotebookClient(
            notebook,
            timeout=1800,
            allow_errors=False,
            kernel_name=KERNEL_NAME,
            resources={"metadata": {"path": str(ROOT)}},
        )
        executed = client.execute()
        destination = OUTPUT / source.name
        nbformat.write(executed, destination)
        print(f"Executed {source.name} -> {destination.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
