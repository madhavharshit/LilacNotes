package com.kin.easynotes.sync

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.navigation.NavController
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import com.kin.easynotes.presentation.screens.settings.SettingsScaffold
import com.kin.easynotes.presentation.screens.settings.model.SettingsViewModel
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import javax.inject.Inject

@HiltViewModel
class SyncModel @Inject constructor(val service: DesktopSync) : ViewModel()

@Composable
fun AutoSync(model: SyncModel = hiltViewModel()) {
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            delay(800)
            while (true) {
                try { model.service.sync() }
                catch (e: CancellationException) { throw e }
                catch (_: Exception) { /* Offline. Retry on the next tick. */ }
                delay(15000)
            }
        }
    }
}

@Composable
fun SyncScreen(settings: SettingsViewModel, nav: NavController, model: SyncModel = hiltViewModel()) {
    val service = model.service
    val scope = rememberCoroutineScope()
    var paired by remember { mutableStateOf(service.current()) }
    var code by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    val scan = rememberLauncherForActivityResult(ScanContract()) { result ->
        result.contents?.let { code = it }
    }
    val candidate = remember(code) { runCatching { Pairing(code.trim()).address }.getOrNull() }
    val address = remember(paired) { runCatching { Pairing(paired).address }.getOrNull() }
    SettingsScaffold(settings, "Desktop sync", { nav.navigateUp() }) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Text(address?.let { "Paired with $it" } ?: "Connect a computer", style = MaterialTheme.typography.titleLarge)
            Text("On the same Wi-Fi, open Device sync on your computer. Scan its private QR code or paste the pairing code.")
            Text("Sync shares all regular notes and deletions with this computer. Vault notes stay on this device. Moving an already shared note to the vault leaves a copy in desktop Trash.")
            OutlinedButton(enabled = !busy, onClick = {
                scan.launch(ScanOptions().setDesiredBarcodeFormats(ScanOptions.QR_CODE)
                    .setBeepEnabled(false).setPrompt("Scan the EasyNotes QR code").setOrientationLocked(false))
            }) { Text("Scan QR code") }
            OutlinedTextField(value = code, onValueChange = { code = it }, singleLine = true,
                enabled = !busy, label = { Text("Pairing code") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth())
            if (candidate != null) Text("Share with $candidate only if this is your computer.")
            if (code.isNotBlank() && candidate == null) Text("Invalid pairing code")
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Button(enabled = !busy && (candidate != null || (code.isBlank() && address != null)), onClick = {
                    busy = true
                    message = "Syncing…"
                    scope.launch {
                        try {
                            service.sync(code.trim().ifEmpty { null })
                            paired = service.current()
                            code = ""
                            message = "Synced successfully"
                        } catch (e: CancellationException) { throw e }
                        catch (_: Exception) {
                            message = "Sync failed. Check Wi-Fi and the desktop address, then retry or scan again."
                        } finally { busy = false }
                    }
                }) { Text(if (candidate != null) "Pair and sync" else "Sync now") }
                if (paired.isNotEmpty()) TextButton(enabled = !busy, onClick = {
                    scope.launch { service.forget(); paired = service.current(); code = ""; message = "Disconnected" }
                }) { Text("Disconnect") }
            }
            if (message.isNotBlank()) Text(message)
            Text("Keep the notes list open to sync automatically every 15 seconds. Edits made offline sync when you reconnect.")
        }
    }
}
