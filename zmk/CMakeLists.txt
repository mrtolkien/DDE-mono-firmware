# SPDX-License-Identifier: MIT

if(CONFIG_DOKODEMO_LIGHTS)
  zephyr_library()
  zephyr_library_sources(src/lights.c)
  zephyr_library_include_directories(${APPLICATION_SOURCE_DIR}/include)
endif()
