PYTHON ?= python3
VENV ?= .venv
VENV_PYTHON = $(VENV)/bin/python
HOST ?= 127.0.0.1
PORT ?= 8021

APP_DIR = backend
APP = app.main:app

.PHONY: help install run dev check clean

help:
	@echo "make install - создать $(VENV) и поставить зависимости"
	@echo "make run     - поднять API на $(HOST):$(PORT)"
	@echo "make dev     - то же, но с автоперезагрузкой"
	@echo "make check   - проверить синтаксис бэкенда"
	@echo "make clean   - удалить $(VENV) и кэши"

$(VENV)/bin/python:
	$(PYTHON) -m venv $(VENV)

install: $(VENV)/bin/python
	$(VENV_PYTHON) -m pip install --upgrade pip
	$(VENV_PYTHON) -m pip install -r $(APP_DIR)/requirements.txt

run: 
	$(VENV_PYTHON) -m uvicorn $(APP) --app-dir $(APP_DIR) --host $(HOST) --port $(PORT)

dev: 
	$(VENV_PYTHON) -m uvicorn $(APP) --app-dir $(APP_DIR) --host $(HOST) --port $(PORT) --reload

check:
	$(PYTHON) -m compileall -q $(APP_DIR)

clean:
	rm -rf $(VENV) $(APP_DIR)/app/__pycache__ $(APP_DIR)/app/*/__pycache__
