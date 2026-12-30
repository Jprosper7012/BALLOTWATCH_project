import NetInfo from "@react-native-community/netinfo";
import { Buffer } from "buffer";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Crypto from "expo-crypto";
import * as FileSystem from "expo-file-system/legacy";
import * as Location from "expo-location";
import * as SecureStore from "expo-secure-store";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { clearCachedBootstrap, readCachedBootstrap, readQueue, writeCachedBootstrap, writeQueue, type QueueItem } from "./queue";

const API = (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, "");
const PARTIES = ["APC", "PDP", "LP", "NNPP"];
const CATEGORIES = ["Material irregularity", "Polling disruption", "Intimidation", "Violence", "Result sheet irregularity", "Accreditation irregularity", "Communication failure", "Other observation"];
type Unit = { id: string; code: string; name: string; state: string; lga: string; latitude: number; longitude: number };

async function api(path: string, token: string, init: RequestInit = {}) {
  const response = await fetch(`${API}${path}`, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "X-BallotWatch-Mobile": "1", ...init.headers } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status})`);
  return body;
}

export default function App() {
  const camera = useRef<CameraView>(null);
  const syncing = useRef(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [token, setToken] = useState<string | null>(null);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<string | null>(null);
  const [agent, setAgent] = useState<{ id: string; name: string } | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [online, setOnline] = useState(false);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<"result" | "incident" | "queue">("result");
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [unitId, setUnitId] = useState("");
  const [votes, setVotes] = useState<Record<string, string>>({});
  const [accreditation, setAccreditation] = useState("");
  const [rejected, setRejected] = useState("0");
  const [observations, setObservations] = useState("");
  const [gps, setGps] = useState<{ latitude: number; longitude: number; accuracyM: number } | null>(null);
  const [photoBase64, setPhotoBase64] = useState<string | undefined>();
  const [cameraOpen, setCameraOpen] = useState(false);
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [severity, setSeverity] = useState("medium");
  const [description, setDescription] = useState("");
  const [locationShared, setLocationShared] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    const unsubscribe = NetInfo.addEventListener((state) => setOnline(Boolean(state.isConnected && state.isInternetReachable !== false)));
    void (async () => {
      try { if (active) setQueue(await readQueue()); } catch { setNotice("Encrypted offline queue could not be opened. Reinstalling could lose any local records."); }
      const saved = await SecureStore.getItemAsync("ballotwatch.mobile-token");
      if (saved && active) {
        const savedExpiry = await SecureStore.getItemAsync("ballotwatch.mobile-expiry");
        if (!savedExpiry || Date.parse(savedExpiry) <= Date.now()) {
          await SecureStore.deleteItemAsync("ballotwatch.mobile-token");
          await SecureStore.deleteItemAsync("ballotwatch.mobile-expiry");
          if (active) setNotice("Your field session expired. Sign in again when you have a connection.");
          if (active) setReady(true);
          return;
        }
        setSessionExpiresAt(savedExpiry);
        const network = await NetInfo.fetch();
        try {
          const data = await api("/api/mobile/bootstrap", saved);
          if (active) { setToken(saved); setAgent(data.user); setUnits(data.units); setQueue((items) => items.filter((item) => item.ownerId === data.user.id)); if (data.units[0]) setUnitId(data.units[0].id); await writeCachedBootstrap(data); }
        } catch {
          if (!network.isConnected) {
            const cached = await readCachedBootstrap<{ user: { id: string; name: string }; units: Unit[] }>();
            if (cached && active) { setToken(saved); setAgent(cached.user); setUnits(cached.units); setQueue((items) => items.filter((item) => item.ownerId === cached.user.id)); if (cached.units[0]) setUnitId(cached.units[0].id); }
          } else await SecureStore.deleteItemAsync("ballotwatch.mobile-token");
        }
      }
      if (active) setReady(true);
    })();
    return () => { active = false; unsubscribe(); };
  }, []);

  const doLogin = async () => {
    if (!API || (!API.startsWith("https://") && !__DEV__)) { setNotice("Set EXPO_PUBLIC_API_URL to the HTTPS address of the BallotWatch server."); return; }
    if (!email.trim() || !password) { setNotice("Enter your assigned email and password."); return; }
    setBusy(true);
    try {
      const response = await fetch(`${API}/api/mobile/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim(), password, mfaCode }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Sign-in failed.");
      await SecureStore.setItemAsync("ballotwatch.mobile-token", body.token, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
      await SecureStore.setItemAsync("ballotwatch.mobile-expiry", body.expiresAt, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
      const data = await api("/api/mobile/bootstrap", body.token);
      setToken(body.token); setSessionExpiresAt(body.expiresAt); setAgent(data.user); setUnits(data.units); setQueue((items) => items.filter((item) => item.ownerId === data.user.id)); await writeCachedBootstrap(data); if (data.units[0]) setUnitId(data.units[0].id); setPassword(""); setMfaCode(""); setNotice(data.units.length ? "Signed in. Choose your assigned polling unit." : "Signed in, but no active polling units are assigned to this account.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not sign in."); }
    finally { setBusy(false); }
  };

  const sendItem = useCallback(async (item: QueueItem) => {
    if (!token) throw new Error("Sign in again to send this submission.");
    let documentPath: string | undefined;
    if (item.kind === "result" && item.photoBase64) {
      const signed = await api("/api/mobile/photo-upload", token, { method: "POST", body: JSON.stringify({ pollingUnitId: item.payload.pollingUnitId }) });
      const bytes = new Uint8Array(Buffer.from(item.photoBase64, "base64"));
      const upload = await fetch(signed.uploadUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: bytes as unknown as BodyInit });
      if (!upload.ok) throw new Error(`Photo upload failed (${upload.status}).`);
      documentPath = signed.path;
    }
    const path = item.kind === "result" ? "/api/mobile/submissions" : "/api/mobile/incidents";
    const result = await api(path, token, { method: "POST", body: JSON.stringify({ ...item.payload, documentAttached: Boolean(documentPath), documentPath }) });
    return result;
  }, [token]);

  const sync = useCallback(async (items: QueueItem[]) => {
    if (!token || !online || syncing.current) return;
    syncing.current = true;
    setBusy(true);
    const next = [...items];
    try {
      for (let index = 0; index < next.length; index++) {
        if (next[index].state === "sent") continue;
        try {
          const result = await sendItem(next[index]);
          next[index] = { ...next[index], state: "sent", photoBase64: undefined, message: result.duplicate ? "Duplicate prevented by the server." : result.reference ?? "Server acknowledged." };
          await writeQueue(next);
        } catch (error) {
          next[index] = { ...next[index], state: "error", message: error instanceof Error ? error.message : "Sync failed." };
          await writeQueue(next);
        }
      }
      setQueue(next);
      setNotice("Sync finished. Review the status for each saved item.");
    } finally { setBusy(false); syncing.current = false; }
  }, [token, online, sendItem]);

  const wasOnline = useRef(false);
  useEffect(() => {
    if (!ready || !token) return;
    const justConnected = online && !wasOnline.current;
    wasOnline.current = online;
    if (justConnected && queue.some((item) => item.state !== "sent")) void sync(queue);
  }, [ready, token, online, queue, sync]);

  const saveOrSend = async (item: QueueItem) => {
    if (!online && sessionExpiresAt && Date.parse(sessionExpiresAt) <= Date.now()) { setNotice("Your offline session expired. Reconnect and sign in before saving more field data."); return; }
    if (online) {
      setBusy(true);
      try {
        const result = await sendItem(item);
        setNotice(`${item.kind === "result" ? "Result" : "Incident"} accepted · ${result.reference ?? "acknowledged"}`);
        return;
      } catch (error) { item.message = error instanceof Error ? error.message : "Could not send."; }
      finally { setBusy(false); }
    }
    const next = [item, ...queue.filter((existing) => existing.ownerId === agent?.id)];
    try { await writeQueue(next); setQueue(next); setNotice(online ? `Could not send; saved securely for retry. ${item.message ?? ""}` : "Saved in the encrypted device queue. It will sync when online."); }
    catch { setNotice("Could not save this submission securely on the device."); }
  };

  const captureGps = async () => {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) { setNotice("Location permission was not granted."); return; }
    try { const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }); setGps({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracyM: Math.round(p.coords.accuracy ?? 0) }); setNotice("GPS location captured."); }
    catch { setNotice("Could not read GPS. Try again where the sky is more visible."); }
  };
  const openCamera = async () => { if (!cameraPermission?.granted) { const result = await requestCameraPermission(); if (!result.granted) return; } setCameraOpen(true); };
  const takePhoto = async () => {
    const photo = await camera.current?.takePictureAsync({ quality: 0.55 });
    setCameraOpen(false);
    if (!photo?.uri) return;
    try {
      const base64 = await FileSystem.readAsStringAsync(photo.uri, { encoding: FileSystem.EncodingType.Base64 });
      if (base64.length > 10_700_000) { setNotice("Photo is too large to queue. Retake it closer to the result sheet."); return; }
      setPhotoBase64(base64); setNotice("Result sheet photo captured and ready to send.");
    } catch { setNotice("Could not prepare the result sheet photo."); }
  };

  const submitResult = async () => {
    if (!unitId) { setNotice("Choose an assigned polling unit."); return; }
    const totalValidVotes = PARTIES.reduce((sum, party) => sum + (Number(votes[party]) || 0), 0);
    const clientId = Crypto.randomUUID();
    const item: QueueItem = { clientId, ownerId: agent!.id, kind: "result", label: `Result · ${units.find((unit) => unit.id === unitId)?.code ?? unitId}`, state: "pending", createdAt: new Date().toISOString(), photoBase64, payload: { clientId, pollingUnitId: unitId, agentId: agent?.id, agentName: agent?.name, votes: Object.fromEntries(PARTIES.map((party) => [party, Number(votes[party]) || 0])), totalValidVotes, accreditation: Number(accreditation) || totalValidVotes + (Number(rejected) || 0), rejectedVotes: Number(rejected) || 0, observations, capturedOffline: !online, submittedAt: new Date().toISOString(), source: "mobile", latitude: gps?.latitude, longitude: gps?.longitude, accuracyM: gps?.accuracyM } };
    await saveOrSend(item);
  };
  const submitIncident = async () => {
    if (!unitId || !description.trim()) { setNotice("Choose your polling unit and describe what happened."); return; }
    const clientId = Crypto.randomUUID();
    const item: QueueItem = { clientId, ownerId: agent!.id, kind: "incident", label: `${category} · ${units.find((unit) => unit.id === unitId)?.code ?? unitId}`, state: "pending", createdAt: new Date().toISOString(), payload: { clientId, pollingUnitId: unitId, category, severity, description: description.trim(), locationShared, latitude: locationShared ? gps?.latitude : undefined, longitude: locationShared ? gps?.longitude : undefined, capturedOffline: !online, actor: agent?.name, occurredAt: new Date().toISOString() } };
    await saveOrSend(item);
  };
  const logout = () => Alert.alert("Sign out?", "Any unsent submissions on this device will be deleted.", [{ text: "Cancel", style: "cancel" }, { text: "Sign out and clear queue", style: "destructive", onPress: () => { void (async () => { if (token) await api("/api/mobile/logout", token, { method: "POST" }).catch(() => undefined); await SecureStore.deleteItemAsync("ballotwatch.mobile-token"); await SecureStore.deleteItemAsync("ballotwatch.mobile-expiry"); await clearCachedBootstrap(); await writeQueue([]); setQueue([]); setToken(null); setSessionExpiresAt(null); setAgent(null); setUnits([]); setUnitId(""); })(); } }]);

  if (!ready) return <View style={s.loading}><ActivityIndicator size="large" color="#167642" /></View>;
  if (!token) return <KeyboardAvoidingView style={s.page} behavior={Platform.OS === "ios" ? "padding" : undefined}><StatusBar style="light" /><View style={s.header}><Text style={s.brand}>BALLOTWATCH</Text><Text style={s.title}>Field sign in</Text><Text style={s.connection}>{online ? "Online" : "Offline"}</Text></View><View style={s.login}><Text style={s.notice}>{notice || "Sign in with the account provided by your coordinator."}</Text><Text style={s.label}>Email</Text><TextInput style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" /><Text style={s.label}>Password</Text><TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" /><Text style={s.label}>Authenticator code</Text><TextInput style={s.input} value={mfaCode} onChangeText={setMfaCode} keyboardType="number-pad" maxLength={6} placeholder="6-digit code" autoComplete="one-time-code" /><Pressable style={[s.button, busy && s.disabled]} disabled={busy} onPress={() => void doLogin()}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={s.buttonText}>Sign in</Text>}</Pressable></View></KeyboardAvoidingView>;

  return <KeyboardAvoidingView style={s.page} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <StatusBar style="light" />
    <View style={s.header}><Text style={s.brand}>BALLOTWATCH</Text><View style={s.headerLine}><View><Text style={s.title}>Field app</Text><Text style={s.connection}>{online ? "● Online" : "● Offline"} · {agent?.name}</Text></View><Pressable onPress={logout}><Text style={s.logout}>Sign out</Text></Pressable></View></View>
    <View style={s.tabs}>{(["result", "incident", "queue"] as const).map((t) => <Pressable key={t} style={[s.tab, tab === t && s.tabActive]} onPress={() => setTab(t)}><Text style={[s.tabText, tab === t && s.tabTextActive]}>{t === "result" ? "Results" : t === "incident" ? "Incident" : `Queue (${queue.filter((item) => item.state !== "sent").length})`}</Text></Pressable>)}</View>
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      {!!notice && <Text style={s.notice}>{notice}</Text>}
      {tab !== "queue" && <><Text style={s.label}>Assigned polling unit</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chips}>{units.map((unit) => <Pressable key={unit.id} onPress={() => setUnitId(unit.id)} style={[s.chip, unit.id === unitId && s.chipSelected]}><Text style={unit.id === unitId ? s.chipTextSelected : s.chipText}>{unit.code}</Text></Pressable>)}</ScrollView>{units.find((unit) => unit.id === unitId) && <Text style={s.help}>{units.find((unit) => unit.id === unitId)?.name} · {units.find((unit) => unit.id === unitId)?.lga}, {units.find((unit) => unit.id === unitId)?.state}</Text>}
        {tab === "result" ? <>
          <Text style={s.section}>Candidate votes</Text>{PARTIES.map((party) => <View style={s.row} key={party}><Text style={s.voteLabel}>{party}</Text><TextInput style={[s.input, s.voteInput]} keyboardType="number-pad" value={votes[party] ?? ""} onChangeText={(value) => setVotes({ ...votes, [party]: value })} placeholder="0" /></View>)}
          <Text style={s.label}>Accreditation</Text><TextInput style={s.input} keyboardType="number-pad" value={accreditation} onChangeText={setAccreditation} placeholder="Optional" />
          <Text style={s.label}>Rejected votes</Text><TextInput style={s.input} keyboardType="number-pad" value={rejected} onChangeText={setRejected} />
          <Text style={s.label}>Notes</Text><TextInput style={[s.input, s.multiline]} multiline value={observations} onChangeText={setObservations} placeholder="Polling conditions or observations" />
          {cameraOpen ? <View style={s.cameraWrap}><CameraView ref={camera} style={s.camera} facing="back" /><Pressable style={s.button} onPress={() => void takePhoto()}><Text style={s.buttonText}>Take photo</Text></Pressable><Pressable onPress={() => setCameraOpen(false)}><Text style={s.cancel}>Cancel camera</Text></Pressable></View> : <Pressable style={s.secondary} onPress={() => void openCamera()}><Text style={s.secondaryText}>{photoBase64 ? "✓ Result sheet photo captured" : "Capture result sheet photo"}</Text></Pressable>}
          <Pressable style={s.secondary} onPress={() => void captureGps()}><Text style={s.secondaryText}>{gps ? `✓ GPS captured (±${gps.accuracyM} m)` : "Capture GPS location"}</Text></Pressable>
          <Pressable style={[s.button, busy && s.disabled]} disabled={busy || units.length === 0} onPress={() => void submitResult()}>{busy ? <ActivityIndicator color="#fff" /> : <Text style={s.buttonText}>{online ? "Send result" : "Save result offline"}</Text>}</Pressable>
        </> : <>
          <Text style={s.label}>Category</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chips}>{CATEGORIES.map((value) => <Pressable key={value} onPress={() => setCategory(value)} style={[s.chip, value === category && s.chipSelected]}><Text style={value === category ? s.chipTextSelected : s.chipText}>{value}</Text></Pressable>)}</ScrollView>
          <Text style={s.label}>Severity</Text><View style={s.row}>{["low", "medium", "high", "critical"].map((value) => <Pressable key={value} onPress={() => setSeverity(value)} style={[s.chip, severity === value && s.chipSelected]}><Text style={severity === value ? s.chipTextSelected : s.chipText}>{value}</Text></Pressable>)}</View>
          <Text style={s.label}>What happened?</Text><TextInput style={[s.input, s.multiline]} multiline value={description} onChangeText={setDescription} placeholder="Describe what you directly observed" />
          <Pressable style={s.secondary} onPress={() => void captureGps()}><Text style={s.secondaryText}>{gps ? `✓ GPS captured (±${gps.accuracyM} m)` : "Capture GPS location"}</Text></Pressable>
          <Pressable style={s.secondary} onPress={() => setLocationShared(!locationShared)}><Text style={s.secondaryText}>{locationShared ? "☑ Share location with response team" : "☐ Share location with response team"}</Text></Pressable>
          <Pressable style={[s.button, busy && s.disabled]} disabled={busy || units.length === 0} onPress={() => void submitIncident()}><Text style={s.buttonText}>{online ? "Send incident report" : "Save incident offline"}</Text></Pressable>
        </>}
      </>}
      {tab === "queue" && <><Text style={s.section}>Saved submissions</Text><Pressable style={[s.button, (!online || busy) && s.disabled]} disabled={!online || busy} onPress={() => void sync(queue)}><Text style={s.buttonText}>{busy ? "Syncing…" : "Sync pending submissions"}</Text></Pressable>{queue.length === 0 ? <Text style={s.empty}>No submissions saved on this device.</Text> : queue.map((item) => <View style={s.queueItem} key={item.clientId}><Text style={s.queueTitle}>{item.label}</Text><Text style={s.queueState}>{item.state.toUpperCase()}</Text><Text style={s.queueMessage}>{item.message ?? "Saved locally; waiting for server acknowledgement."}</Text></View>)}</>}
      <Text style={s.footnote}>Offline submissions are encrypted on this device and remain pending until acknowledged by the server.</Text>
    </ScrollView>
  </KeyboardAvoidingView>;
}

const s = StyleSheet.create({ page: { flex: 1, backgroundColor: "#f4f7f5" }, loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#f4f7f5" }, header: { backgroundColor: "#0d342b", paddingTop: 55, paddingHorizontal: 20, paddingBottom: 18 }, headerLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, brand: { color: "#91d5a5", fontSize: 11, fontWeight: "800", letterSpacing: 2 }, title: { color: "#fff", fontSize: 25, fontWeight: "800", marginTop: 5 }, connection: { color: "#c3d5cc", marginTop: 7, fontSize: 12 }, logout: { color: "#d2e8d9", fontSize: 12, fontWeight: "700", padding: 8 }, tabs: { flexDirection: "row", backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#dfe7e2" }, tab: { flex: 1, alignItems: "center", padding: 14, borderBottomWidth: 2, borderBottomColor: "transparent" }, tabActive: { borderBottomColor: "#19834b" }, tabText: { color: "#67756d", fontWeight: "700" }, tabTextActive: { color: "#12683a" }, content: { padding: 18, paddingBottom: 35 }, login: { padding: 20 }, notice: { backgroundColor: "#e8f2eb", color: "#245d3b", padding: 12, borderRadius: 9, marginBottom: 16, fontSize: 13 }, label: { color: "#34463c", fontSize: 13, fontWeight: "700", marginTop: 13, marginBottom: 6 }, section: { color: "#143a2a", fontWeight: "800", fontSize: 17, marginTop: 17, marginBottom: 10 }, input: { borderWidth: 1, borderColor: "#d5dfd9", borderRadius: 8, backgroundColor: "#fff", paddingHorizontal: 12, paddingVertical: 11, color: "#1e3027", fontSize: 15 }, row: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 7 }, voteLabel: { color: "#36463d", width: 58, fontWeight: "800" }, voteInput: { flex: 1 }, multiline: { minHeight: 82, textAlignVertical: "top" }, secondary: { borderWidth: 1, borderColor: "#b9cbbf", backgroundColor: "#fff", padding: 13, borderRadius: 8, marginTop: 10 }, secondaryText: { color: "#175f38", fontWeight: "700", textAlign: "center" }, button: { backgroundColor: "#167642", padding: 15, borderRadius: 9, alignItems: "center", marginTop: 16 }, buttonText: { color: "#fff", fontWeight: "800", fontSize: 15 }, disabled: { opacity: 0.5 }, chips: { flexGrow: 0, marginTop: 2 }, chip: { borderRadius: 20, borderWidth: 1, borderColor: "#cedbd2", paddingHorizontal: 11, paddingVertical: 8, marginRight: 6, marginBottom: 5, backgroundColor: "#fff" }, chipSelected: { borderColor: "#167642", backgroundColor: "#e4f2e8" }, chipText: { color: "#45594c", fontSize: 12 }, chipTextSelected: { color: "#12683a", fontWeight: "800", fontSize: 12 }, cameraWrap: { overflow: "hidden", borderRadius: 10, backgroundColor: "#17231c", alignItems: "center", paddingBottom: 12, marginTop: 10 }, camera: { width: "100%", height: 320 }, cancel: { color: "#fff", marginTop: 12 }, empty: { textAlign: "center", color: "#718077", padding: 30 }, queueItem: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#dce5df", borderRadius: 9, padding: 13, marginTop: 9 }, queueTitle: { color: "#24382c", fontWeight: "800" }, queueState: { color: "#167642", fontSize: 11, fontWeight: "800", marginTop: 5 }, queueMessage: { color: "#68766e", fontSize: 12, marginTop: 4 }, help: { color: "#728177", fontSize: 11, marginTop: 6 }, footnote: { color: "#7b8981", fontSize: 11, marginTop: 22, textAlign: "center" } });
