package com.aktyr.craftbuddy.vk

import android.util.Base64
import androidx.lifecycle.LifecycleOwner
import com.vk.id.AccessToken
import com.vk.id.VKID
import com.vk.id.auth.AuthCodeData
import com.vk.id.auth.VKIDAuthCallback
import com.vk.id.auth.VKIDAuthFail
import com.vk.id.auth.VKIDAuthParams
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.MessageDigest
import java.security.SecureRandom

/**
 * Нативный вход через VK ID SDK.
 *
 * Kotlin-часть только открывает форму VK и возвращает код авторизации вместе
 * с PKCE-параметрами. Обмен кода на токен и проверку возраста выполняет
 * сервер: VK привязывает access token к IP, поэтому делать это на устройстве
 * нельзя.
 */
class CraftBuddyVkModule : Module() {
  private val random = SecureRandom()

  /** Текущий запрос входа: второй параллельный вызов не должен открывать форму. */
  private var pending: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("CraftBuddyVk")

    OnCreate {
      initSdk()
    }

    AsyncFunction("startAuth") { promise: Promise ->
      startAuth(promise)
    }
  }

  private fun initSdk() {
    synchronized(lock) {
      if (sdkInitialized) return
      val context = appContext.reactContext?.applicationContext ?: return
      VKID.init(context)
      sdkInitialized = true
    }
  }

  private fun startAuth(promise: Promise) {
    val activity = appContext.currentActivity
    if (activity == null) {
      promise.reject("no_activity", "Экран приложения недоступен")
      return
    }
    if (activity !is LifecycleOwner) {
      promise.reject("no_activity", "Активность не поддерживает жизненный цикл")
      return
    }

    // OnCreate мог сработать до появления React-контекста.
    try {
      initSdk()
    } catch (error: Throwable) {
      promise.reject("auth_failed", error.message, error)
      return
    }

    synchronized(lock) {
      if (pending != null) {
        promise.reject("in_progress", "Вход через VK уже открыт")
        return
      }
      pending = promise
    }

    val codeVerifier = randomToken(32)
    val codeChallenge = codeChallenge(codeVerifier)
    val state = randomToken(32)

    val callback = object : VKIDAuthCallback {
      override fun onAuthCode(data: AuthCodeData, isCompletion: Boolean) {
        // Промежуточный шаг VK не содержит финального кода.
        if (!isCompletion) return
        resolve(
          mapOf(
            "code" to data.code,
            "codeVerifier" to codeVerifier,
            "deviceId" to data.deviceId,
            "state" to state,
          ),
        )
      }

      override fun onAuth(accessToken: AccessToken) {
        // При codeChallenge SDK обязан вернуть код, а не токен.
        // Если поведение изменится, лучше явно провалить вход, чем отдать
        // на сервер пустые PKCE-параметры.
        reject("auth_failed", "VK вернул токен вместо кода авторизации", null)
      }

      override fun onFail(fail: VKIDAuthFail) {
        val code = when (fail) {
          is VKIDAuthFail.Canceled -> "cancelled"
          is VKIDAuthFail.NoBrowserAvailable -> "no_browser"
          else -> "auth_failed"
        }
        reject(code, fail.description, null)
      }
    }

    val params = VKIDAuthParams {
      this.codeChallenge = codeChallenge
      this.state = state
    }

    activity.runOnUiThread {
      try {
        VKID.instance.authorize(activity, callback, params)
      } catch (error: Throwable) {
        reject("auth_failed", error.message, error)
      }
    }
  }

  private fun resolve(payload: Map<String, String>) {
    takePending()?.resolve(payload)
  }

  private fun reject(code: String, message: String?, cause: Throwable?) {
    takePending()?.reject(code, message, cause)
  }

  private fun takePending(): Promise? =
    synchronized(lock) {
      val current = pending
      pending = null
      current
    }

  private fun randomToken(bytes: Int): String {
    val buffer = ByteArray(bytes)
    random.nextBytes(buffer)
    return Base64.encodeToString(
      buffer,
      Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
    )
  }

  private fun codeChallenge(verifier: String): String {
    val digest = MessageDigest.getInstance("SHA-256")
      .digest(verifier.toByteArray(Charsets.US_ASCII))
    return Base64.encodeToString(
      digest,
      Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING,
    )
  }

  private companion object {
    private val lock = Any()

    @Volatile
    private var sdkInitialized = false
  }
}
