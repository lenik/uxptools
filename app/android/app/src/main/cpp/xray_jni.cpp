#include <jni.h>
#include <stdlib.h>
#include <string.h>

/* Declared in runtime/android/include/xray.h when libxray is linked. */
extern "C" {
const char *xray_version(void);
const char *xray_last_error(void);
int xray_start(const char *json_config_path);
void xray_stop(void);
int xray_running(void);
}

static jstring cstr_to_j(JNIEnv *env, const char *s) {
  if (!s) s = "";
  jstring out = env->NewStringUTF(s);
  free((void *)s); /* cgo C.CString */
  return out;
}

extern "C" JNIEXPORT jstring JNICALL
Java_net_bodz_uxp_core_XrayBridge_nativeVersion(JNIEnv *env, jclass) {
  return cstr_to_j(env, xray_version());
}

extern "C" JNIEXPORT jstring JNICALL
Java_net_bodz_uxp_core_XrayBridge_nativeLastError(JNIEnv *env, jclass) {
  return cstr_to_j(env, xray_last_error());
}

extern "C" JNIEXPORT jint JNICALL
Java_net_bodz_uxp_core_XrayBridge_nativeStart(JNIEnv *env, jclass, jstring path) {
  const char *p = env->GetStringUTFChars(path, nullptr);
  int rc = xray_start(p);
  env->ReleaseStringUTFChars(path, p);
  return rc;
}

extern "C" JNIEXPORT void JNICALL
Java_net_bodz_uxp_core_XrayBridge_nativeStop(JNIEnv *, jclass) {
  xray_stop();
}

extern "C" JNIEXPORT jboolean JNICALL
Java_net_bodz_uxp_core_XrayBridge_nativeRunning(JNIEnv *, jclass) {
  return xray_running() ? JNI_TRUE : JNI_FALSE;
}
