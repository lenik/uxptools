# port/android/jni — stage JNI shim sources next to runtime for app packaging
PORTNAME := jni
include ../lib.mk

JNI_SRC := $(REPO_ROOT)/app/android/app/src/main/cpp/xray_jni.cpp
HDR := $(REPO_ROOT)/port/xray-core/mobile/xray.h

.PHONY: fetch extract stage install
fetch extract:
	@true
stage: | $(INCDIR) $(LIBDIR)
	$(MKDIR_P) "$(LIBDIR)/jni"
	install -m 0644 "$(HDR)" "$(INCDIR)/xray.h"
	install -m 0644 "$(JNI_SRC)" "$(LIBDIR)/jni/xray_jni.cpp"
	@printf '%s\n' \
	  '# JNI packaging' \
	  '# 1. make -C port/android xray   → lib/<abi>/libxray.so' \
	  '# 2. copy libxray.so → app/android/app/src/main/jniLibs/<abi>/' \
	  '# 3. compile xray_jni.cpp into the APK (or prebuilt .so with JNI exports)' \
	  > "$(LIBDIR)/jni/README.md"
install: stage
	@test -f "$(INCDIR)/xray.h"
	@test -f "$(LIBDIR)/jni/xray_jni.cpp"
	@echo "installed $(LIBDIR)/jni/ + $(INCDIR)/xray.h"
