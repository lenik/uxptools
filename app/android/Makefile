# Convenience: sync web/dist + libxray jniLibs then remind to gradle.
SHELL := /bin/bash
ROOT := $(abspath $(dir $(lastword $(MAKEFILE_LIST)))/../..)
APP := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))

.PHONY: assets jni help

help:
	@echo "make -C app/android assets   # copy web/dist → app assets"
	@echo "make -C app/android jni      # copy runtime/android libxray.so → jniLibs"

assets:
	cd "$(ROOT)/web" && pnpm build
	mkdir -p "$(APP)/app/src/main/assets"
	cp -a "$(ROOT)/web/dist/." "$(APP)/app/src/main/assets/"
	@echo "assets synced"

jni:
	@for abi in arm64-v8a armeabi-v7a; do \
	  src="$(ROOT)/runtime/android/lib/$$abi/libxray.so"; \
	  if [[ -f "$$src" ]]; then \
	    mkdir -p "$(APP)/app/src/main/jniLibs/$$abi"; \
	    cp -f "$$src" "$(APP)/app/src/main/jniLibs/$$abi/"; \
	    echo "copied $$abi"; \
	  fi; \
	done
