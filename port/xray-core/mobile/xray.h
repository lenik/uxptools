/* SPDX-License-Identifier: AGPL-3.0-or-later WITH additional-restrictions
 * C ABI for libxray (Xray-core embedded). Caller frees strings from
 * xray_version / xray_last_error with free(3) if the toolchain returns
 * malloc'd C strings (cgo C.CString).
 */
#ifndef UXP_LIBXRAY_H
#define UXP_LIBXRAY_H

#ifdef __cplusplus
extern "C" {
#endif

const char *xray_version(void);
const char *xray_last_error(void);
int xray_start(const char *json_config_path);
void xray_stop(void);
int xray_running(void);

#ifdef __cplusplus
}
#endif

#endif /* UXP_LIBXRAY_H */
