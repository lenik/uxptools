# Load REMOTE / PORT_BASE: shell env & make cmdline win over .env, then hardcoded defaults.
# Include from repo-root Makefiles:  include mk/env.mk

_ENV_MK_DIR := $(dir $(abspath $(lastword $(MAKEFILE_LIST))))
_REPO_ROOT  := $(abspath $(_ENV_MK_DIR)/..)

# Capture before .env clobbers origin
_REMOTE_PRESERVE    := $(if $(filter environment command line,$(origin REMOTE)),$(REMOTE),)
_PORT_BASE_PRESERVE := $(if $(filter environment command line,$(origin PORT_BASE)),$(PORT_BASE),)

-include $(_REPO_ROOT)/.env

ifneq ($(_REMOTE_PRESERVE),)
  override REMOTE := $(_REMOTE_PRESERVE)
endif
ifneq ($(_PORT_BASE_PRESERVE),)
  override PORT_BASE := $(_PORT_BASE_PRESERVE)
endif

REMOTE    ?= kr1
PORT_BASE ?= 527

export REMOTE PORT_BASE
