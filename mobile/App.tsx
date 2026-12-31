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

const CATEGORIES = ["Material irregularity", "Polling disruption", "Intimidation", "Violence", "Result sheet irregularity", "Accreditation irregularity", "Communication failure", "Other observation"];
type Bootstrap = { user: { id: string; name: string }; units: Unit[]; parties: string[] };
type Unit = { id: string; electionId: string; code: string; name: string; state: string; lga: string; latitude: number; longitude: number };

const unitKey = (unit: Unit) => `${unit.id}:${unit.electionId}`;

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
  const [parties, setParties] = useState<string[]>([]);
  const [online, setOnline] = useState(false);
  const [ready, setReady] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const [tab, setTab] = useState<"result" | "incident" | "queue">("result");
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [unitId, setUnitId] = useState("");
  const selectedUnit = units.find((unit) => unitKey(unit) === unitId);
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
      try {
        const savedQueue = await readQueue();
        if (active) { setQueue(savedQueue); setStorageReady(true); }
      } catch {
        if (active) { setNotice("Encrypted offline storage could not be opened. Contact your coordinator before reinstalling."); setReady(true); }
        return;
      }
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
          const data: Bootstrap = await api("/api/mobile/bootstrap", saved);
          if (active) { setToken(saved); setAgent(data.user); setUnits(data.units); setParties(data.parties ?? []); setQueue((items) => items.filter((item) => item.ownerId === data.user.id)); if (data.units[0]) setUnitId(unitKey(data.units[0])); await writeCachedBootstrap(data); }
        } catch {
          if (!network.isConnected) {
            const cached = await readCachedBootstrap<Bootstrap>();
            if (cached && active) { setToken(saved); setAgent(cached.user); setUnits(cached.units); setParties(cached.parties ?? []); setQueue((items) => items.filter((item) => item.ownerId === cached.user.id)); if (cached.units[0]) setUnitId(unitKey(cached.units[0])); }
          } else await SecureStore.deleteItemAsync("ballotwatch.mobile-token");
        }
      }
      if (active) setReady(true);
    })().catch(() => {
      if (active) { setNotice("Could not restore the field session. Contact your coordinator if this continues."); setReady(true); }
    });
    return () => { active = false; unsubscribe(); };
  }, []);

  const doLogin = async () => {
    if (!storageReady) { setNotice("Encrypted offline storage is required. Contact your coordinator."); return; }
    if (!API || (!API.startsWith("https://") && !__DEV__)) { setNotice("Set EXPO_PUBLIC_API_URL to the HTTPS address of the BallotWatch server."); return; }
    if (!email.trim() || !password) { setNotice("Enter your assigned email and password."); return; }
    setBusy(true);
    try {
      const response = await fetch(`${API}/api/mobile/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim(), password, mfaCode }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Sign-in failed.");
      await SecureStore.setItemAsync("ballotwatch.mobile-token", body.token, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
      await SecureStore.setItemAsync("ballotwatch.mobile-expiry", body.expiresAt, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
      const data: Bootstrap = await api("/api/mobile/bootstrap", body.token);
      setToken(body.token); setSessionExpiresAt(body.expiresAt); setAgent(data.user); setUnits(data.units); setParties(data.parties ?? []); setQueue((items) => items.filter((item) => item.ownerId === data.user.id)); await writeCachedBootstrap(data); if (data.units[0]) setUnitId(unitKey(data.units[0])); setPassword(""); setMfaCode(""); setNotice(data.units.length ? "Signed in. Choose your assigned polling unit." : "Signed in, but no active polling units are assigned to this account.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Could not sign in."); }
    finally { setBusy(false); }
  };

  const sendItem = useCallback(async (item: QueueItem, persistPrepared: () => Promise<void>) => {
    if (!token) throw new Error("Sign in again to send this submission.");
    let documentPath: string | undefined;
    if (item.kind === "result" && item.photoBase64 && !item.documentPath) {
      const signed = await api("/api/mobile/photo-upload", token, { method: "POST", body: JSON.stringify({ pollingUnitId: item.payload.pollingUnitId }) });
      const bytes = new Uint8Array(Buffer.from(item.photoBase64, "base64"));
      const upload = await fetch(signed.uploadUrl, { method: "PUT", headers: { "Content-Type": "image/jpeg", ...signed.uploadHeaders }, body: bytes as unknown as BodyInit });
      if (!upload.ok) throw new Error(`Photo upload failed (${upload.status}).`);
      item.documentPath = signed.path;
      await persistPrepared();
    }
    documentPath = item.documentPath;
    const path = item.kind === "result" ? "/api/mobile/submissions" : "/api/mobile/incidents";
    // Restrict requests to the API contract, including for records queued by older builds.
    const fields = item.kind === "result"
      ? ["clientId", "pollingUnitId", "electionId", "votes", "totalValidVotes", "accreditation", "rejectedVotes", "observations", "capturedOffline", "submittedAt", "source", "latitude", "longitude", "accuracyM"]
      : ["clientId", "pollingUnitId", "electionId", "category", "severity", "description", "locationShared", "latitude", "longitude", "capturedOffline", "occurredAt"];
    const payload = Object.fromEntries(fields.filter((key) => item.payload[key] !== undefined).map((key) => [key, item.payload[key]]));
    if (item.kind === "result") { payload.documentAttached = Boolean(documentPath); if (documentPath) payload.documentPath = documentPath; }
    const result = await api(path, token, { method: "POST", body: JSON.stringify(payload) });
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
          const result = await sendItem(next[index], () => writeQueue(next, next[index].ownerId));
          next[index] = { ...next[index], state: "sent", photoBase64: undefined, message: result.duplicate ? "Duplicate prevented by the server." : result.reference ?? "Server acknowledged." };
          await writeQueue(next, next[0].ownerId);
        } catch (error) {
          next[index] = { ...next[index], state: "error", message: error instanceof Error ? error.message : "Sync failed." };
          await writeQueue(next, next[0].ownerId);
        }
      }
      setQueue(next);
      setNotice("Sync finished. Review the status for each saved item.");
    } catch {
      setNotice("Sync could not update encrypted storage. Contact your coordinator before retrying.");
    } finally { setBusy(false); syncing.current = false; }
  }, [token, online, sendItem]);

  const wasOnline = useRef(false);
  useEffect(() => {
    if (!token) { wasOnline.current = false; return; }
    if (!ready) return;
    const justConnected = online && !wasOnline.current;
    wasOnline.current = online;
    if (justConnected && queue.some((item) => item.state !== "sent")) void sync(queue);
  }, [ready, token, online, queue, sync]);

  const saveOrSend = async (item: QueueItem) => {
    if (!agent || syncing.current) return false;
    if (sessionExpiresAt && Date.parse(sessionExpiresAt) <= Date.now()) { setNotice("Your session expired. Reconnect and sign in before saving more field data."); return false; }
    const next = [item, ...queue.filter((existing) => existing.ownerId === agent.id)];
    try {
      // Persist before sending, so a lost acknowledgement can be retried safely.
      await writeQueue(next, next[0].ownerId);
      setQueue(next);
      if (online) await sync(next);
      else setNotice("Saved in the encrypted device queue. It will sync when online.");
      return true;
    } catch { setNotice("Could not save this submission securely on the device."); return false; }
  };

  const captureGps = async () => {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) { setNotice("Location permission was not granted."); return; }
    try { const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }); setGps({ latitude: p.coords.latitude, longitude: p.coords.longitude, accuracyM: Math.round(p.coords.accuracy ?? 100000) }); setNotice("GPS location captured."); }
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
    if (!selectedUnit?.electionId || !agent || parties.length === 0) { setNotice("Choose an assigned polling unit with an available party list."); return; }
    const values = [...parties.map((party) => votes[party] ?? "0"), accreditation, rejected || "0"];
    if (values.some((value) => !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) > 10000000)) {
      setNotice("Enter whole numbers from 0 to 10,000,000 for all vote fields, including accreditation."); return;
    }
    const cast = parties.reduce((sum, party) => sum + Number(votes[party] || 0), 0) + Number(rejected || 0);
    if (cast > Number(accreditation)) { setNotice("Votes cast cannot exceed accreditation."); return; }
    const totalValidVotes = parties.reduce((sum, party) => sum + (Number(votes[party]) || 0), 0);
    const clientId = Crypto.randomUUID();
    const item: QueueItem = { clientId, ownerId: agent!.id, kind: "result", label: `Result · ${selectedUnit.code}`, state: "pending", createdAt: new Date().toISOString(), photoBase64, payload: { clientId, pollingUnitId: selectedUnit.id, electionId: selectedUnit.electionId, votes: Object.fromEntries(parties.map((party) => [party, Number(votes[party]) || 0])), totalValidVotes, accreditation: Number(accreditation), rejectedVotes: Number(rejected) || 0, observations, capturedOffline: !online, submittedAt: new Date().toISOString(), source: "mobile", latitude: gps?.latitude, longitude: gps?.longitude, accuracyM: gps?.accuracyM } };
    if (await saveOrSend(item)) { setVotes({}); setAccreditation(""); setRejected("0"); setObservations(""); setPhotoBase64(undefined); setGps(null); }
  };
  const submitIncident = async () => {
    if (!selectedUnit?.electionId || !agent || !description.trim()) { setNotice("Choose your polling unit and describe what happened."); return; }
    if (locationShared && !gps) { setNotice("Capture GPS before sharing the location."); return; }
    if (description.trim().length > 4000) { setNotice("Incident descriptions must be 4,000 characters or fewer."); return; }
    const clientId = Crypto.randomUUID();
    const item: QueueItem = { clientId, ownerId: agent!.id, kind: "incident", label: `${category} · ${selectedUnit.code}`, state: "pending", createdAt: new Date().toISOString(), payload: { clientId, pollingUnitId: selectedUnit.id, electionId: selectedUnit.electionId, category, severity, description: description.trim(), locationShared, latitude: locationShared ? gps?.latitude : undefined, longitude: locationShared ? gps?.longitude : undefined, capturedOffline: !online, occurredAt: new Date().toISOString() } };
    if (await saveOrSend(item)) { setDescription(""); setGps(null); setLocationShared(false); setSeverity("medium"); setCategory(CATEGORIES[0]); }
  };
  const logout = () => {
    const finish = async (clear: boolean) => {
      try {
        if (token) await api("/api/mobile/logout", token, { method: "POST" }).catch(() => undefined);
        if (clear && agent) await writeQueue([], agent.id);
        await SecureStore.deleteItemAsync("ballotwatch.mobile-token");
        await SecureStore.deleteItemAsync("ballotwatch.mobile-expiry");
        await clearCachedBootstrap();
        setQueue([]); setToken(null); setSessionExpiresAt(null); setAgent(null); setUnits([]); setParties([]); setUnitId("");
        setVotes({}); setAccreditation(""); setRejected("0"); setObservations(""); setPhotoBase64(undefined); setGps(null);
        setDescription(""); setLocationShared(false); setNotice("Signed out.");
      } catch { setNotice("Could not clear local session data. Contact your coordinator."); }
    };
    Alert.alert("Sign out?", "You can keep unsent submissions encrypted on this device for your next sign-in.", [
      { text: "Cancel", style: "cancel" },
      { text: "Keep queue and sign out", onPress: () => void finish(false) },
      { text: "Delete queue and sign out", style: "destructive", onPress: () => void finish(true) },
    ]);
  };

  if (!ready) return <View style={s.loading}><ActivityIndicator size="large" color="#ff7626" /></View>;
  if (!token) return <KeyboardAvoidingView style={s.page} behavior={Platform.OS === "ios" ? "padding" : undefined}><StatusBar style="light" /><View style={s.header}><View pointerEvents="none" style={s.headerGlow} /><Text style={s.brand}>BALLOTWATCH</Text><Text style={s.title}>Field sign in</Text><Text style={s.connection}>{online ? "Online" : "Offline"}</Text></View><View style={s.login}><Text style={s.notice}>{notice || "Sign in with the account provided by your coordinator."}</Text><Text style={s.label}>Email</Text><TextInput placeholderTextColor="#958c84" style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" /><Text style={s.label}>Password</Text><TextInput placeholderTextColor="#958c84" style={s.input} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" /><Text style={s.label}>Authenticator code</Text><TextInput placeholderTextColor="#958c84" style={s.input} value={mfaCode} onChangeText={setMfaCode} keyboardType="number-pad" maxLength={6} placeholder="6-digit code" autoComplete="one-time-code" /><Pressable style={[s.button, busy && s.disabled]} disabled={busy || !storageReady} onPress={() => void doLogin()}>{busy ? <ActivityIndicator color="#160b05" /> : <Text style={s.buttonText}>Sign in</Text>}</Pressable></View></KeyboardAvoidingView>;

  return <KeyboardAvoidingView style={s.page} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <StatusBar style="light" />
    <View style={s.header}><View pointerEvents="none" style={s.headerGlow} /><Text style={s.brand}>BALLOTWATCH</Text><View style={s.headerLine}><View><Text style={s.title}>Field app</Text><Text style={s.connection}>{online ? "● Online" : "● Offline"} · {agent?.name}</Text></View><Pressable disabled={busy} onPress={logout}><Text style={s.logout}>Sign out</Text></Pressable></View></View>

    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      {!!notice && <Text style={s.notice}>{notice}</Text>}
      {tab !== "queue" && <><Text style={s.label}>Assigned polling unit</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chips}>{units.map((unit) => <Pressable key={unitKey(unit)} onPress={() => { setUnitId(unitKey(unit)); setGps(null); }} style={[s.chip, unitKey(unit) === unitId && s.chipSelected]}><Text style={unitKey(unit) === unitId ? s.chipTextSelected : s.chipText}>{unit.code} · {unit.electionId}</Text></Pressable>)}</ScrollView>{selectedUnit && <Text style={s.help}>{selectedUnit.name} · {selectedUnit.lga}, {selectedUnit.state}</Text>}
        {tab === "result" ? <>
          <Text style={s.section}>Candidate votes</Text>{parties.map((party) => <View style={s.row} key={party}><Text style={s.voteLabel}>{party}</Text><TextInput placeholderTextColor="#958c84" style={[s.input, s.voteInput]} keyboardType="number-pad" value={votes[party] ?? ""} onChangeText={(value) => setVotes({ ...votes, [party]: value })} placeholder="0" /></View>)}
          <Text style={s.label}>Accreditation</Text><TextInput placeholderTextColor="#958c84" style={s.input} keyboardType="number-pad" value={accreditation} onChangeText={setAccreditation} placeholder="Enter accredited voters" />
          <Text style={s.label}>Rejected votes</Text><TextInput placeholderTextColor="#958c84" style={s.input} keyboardType="number-pad" value={rejected} onChangeText={setRejected} />
          <Text style={s.label}>Notes</Text><TextInput placeholderTextColor="#958c84" style={[s.input, s.multiline]} multiline maxLength={2000} value={observations} onChangeText={setObservations} placeholder="Polling conditions or observations" />
          {cameraOpen ? <View style={s.cameraWrap}><CameraView ref={camera} style={s.camera} facing="back" /><Pressable style={s.button} onPress={() => void takePhoto()}><Text style={s.buttonText}>Take photo</Text></Pressable><Pressable onPress={() => setCameraOpen(false)}><Text style={s.cancel}>Cancel camera</Text></Pressable></View> : <Pressable style={s.secondary} onPress={() => void openCamera()}><Text style={s.secondaryText}>{photoBase64 ? "✓ Result sheet photo captured" : "Capture result sheet photo"}</Text></Pressable>}
          <Pressable style={s.secondary} onPress={() => void captureGps()}><Text style={s.secondaryText}>{gps ? `✓ GPS captured (±${gps.accuracyM} m)` : "Capture GPS location"}</Text></Pressable>
          <Pressable style={[s.button, busy && s.disabled]} disabled={busy || units.length === 0 || parties.length === 0} onPress={() => void submitResult()}>{busy ? <ActivityIndicator color="#160b05" /> : <Text style={s.buttonText}>{online ? "Send result" : "Save result offline"}</Text>}</Pressable>
        </> : <>
          <Text style={s.label}>Category</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.chips}>{CATEGORIES.map((value) => <Pressable key={value} onPress={() => setCategory(value)} style={[s.chip, value === category && s.chipSelected]}><Text style={value === category ? s.chipTextSelected : s.chipText}>{value}</Text></Pressable>)}</ScrollView>
          <Text style={s.label}>Severity</Text><View style={s.row}>{["low", "medium", "high", "critical"].map((value) => <Pressable key={value} onPress={() => setSeverity(value)} style={[s.chip, severity === value && s.chipSelected]}><Text style={severity === value ? s.chipTextSelected : s.chipText}>{value}</Text></Pressable>)}</View>
          <Text style={s.label}>What happened?</Text><TextInput placeholderTextColor="#958c84" style={[s.input, s.multiline]} multiline maxLength={4000} value={description} onChangeText={setDescription} placeholder="Describe what you directly observed" />
          <Pressable style={s.secondary} onPress={() => void captureGps()}><Text style={s.secondaryText}>{gps ? `✓ GPS captured (±${gps.accuracyM} m)` : "Capture GPS location"}</Text></Pressable>
          <Pressable style={s.secondary} onPress={() => setLocationShared(!locationShared)}><Text style={s.secondaryText}>{locationShared ? "☑ Share location with response team" : "☐ Share location with response team"}</Text></Pressable>
          <Pressable style={[s.button, busy && s.disabled]} disabled={busy || units.length === 0} onPress={() => void submitIncident()}><Text style={s.buttonText}>{online ? "Send incident report" : "Save incident offline"}</Text></Pressable>
        </>}
      </>}
      {tab === "queue" && <><Text style={s.section}>Saved submissions</Text><Pressable style={[s.button, (!online || busy) && s.disabled]} disabled={!online || busy} onPress={() => void sync(queue)}><Text style={s.buttonText}>{busy ? "Syncing…" : "Sync pending submissions"}</Text></Pressable>{queue.length === 0 ? <Text style={s.empty}>No submissions saved on this device.</Text> : queue.map((item) => <View style={s.queueItem} key={item.clientId}><Text style={s.queueTitle}>{item.label}</Text><Text style={s.queueState}>{item.state.toUpperCase()}</Text><Text style={s.queueMessage}>{item.message ?? "Saved locally; waiting for server acknowledgement."}</Text></View>)}</>}
      <Text style={s.footnote}>Offline submissions are encrypted on this device and remain pending until acknowledged by the server.</Text>
    </ScrollView>
    <View style={s.tabs} accessibilityRole="tablist">
      {(["result", "incident", "queue"] as const).map((t, index) => <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} style={s.tab} onPress={() => setTab(t)}>
        <View style={[s.tabIcon, tab === t && s.tabActive]}><Text style={[s.tabSymbol, tab === t && s.tabTextActive]}>{["▤", "△", "◷"][index]}</Text></View>
        <Text style={[s.tabText, tab === t && s.tabTextActive]}>{t === "result" ? "Results" : t === "incident" ? "Incident" : "Queue"}{t === "queue" && queue.some(item => item.state !== "sent") ? " · " + queue.filter(item => item.state !== "sent").length : ""}</Text>
      </Pressable>)}
    </View>
  </KeyboardAvoidingView>;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0b0a09" },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#0b0a09" },
  header: { overflow: "hidden", backgroundColor: "#17110e", paddingTop: 55, paddingHorizontal: 20, paddingBottom: 20, borderBottomWidth: 1, borderBottomColor: "#38271d" },
  headerGlow: { position: "absolute", top: -115, right: -80, width: 240, height: 180, borderRadius: 120, backgroundColor: "#653019", opacity: 0.55, transform: [{ rotate: "-20deg" }] },
  headerLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  brand: { color: "#ff914e", fontSize: 11, fontWeight: "800", letterSpacing: 2 },
  title: { color: "#f5f2ef", fontSize: 28, fontWeight: "700", marginTop: 5 },
  connection: { color: "#c3bcb6", marginTop: 7, fontSize: 12 },
  logout: { color: "#ff914e", fontSize: 12, fontWeight: "700", padding: 8 },
  tabs: { flexDirection: "row", backgroundColor: "#171513", borderTopWidth: 1, borderTopColor: "#302b27", paddingVertical: 8, paddingBottom: 12 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", gap: 3, minHeight: 48 },
  tabIcon: { width: 32, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  tabActive: { backgroundColor: "#352116", borderWidth: 1, borderColor: "#77401f" },
  tabSymbol: { color: "#9d958e", fontSize: 20 },
  tabText: { color: "#9d958e", fontWeight: "600", fontSize: 11 },
  tabTextActive: { color: "#ff914e" },
  content: { padding: 18, paddingBottom: 25 },
  login: { padding: 20, margin: 16, backgroundColor: "#171615", borderWidth: 1, borderColor: "#302b27", borderRadius: 20 },
  notice: { backgroundColor: "#2b2119", color: "#e7c2a6", padding: 12, borderRadius: 12, marginBottom: 16, fontSize: 13 },
  label: { color: "#c3bcb6", fontSize: 13, fontWeight: "700", marginTop: 13, marginBottom: 6 },
  section: { color: "#f5f2ef", fontWeight: "700", fontSize: 19, marginTop: 17, marginBottom: 10 },
  input: { borderWidth: 1, borderColor: "#413a34", borderRadius: 12, backgroundColor: "#171615", paddingHorizontal: 12, paddingVertical: 11, color: "#f5f2ef", fontSize: 15 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 7 },
  voteLabel: { color: "#c3bcb6", width: 58, fontWeight: "700" },
  voteInput: { flex: 1 }, multiline: { minHeight: 82, textAlignVertical: "top" },
  secondary: { borderWidth: 1, borderColor: "#413a34", backgroundColor: "#1b1917", padding: 13, borderRadius: 12, marginTop: 10 },
  secondaryText: { color: "#ff914e", fontWeight: "700", textAlign: "center" },
  button: { backgroundColor: "#ff7626", padding: 15, borderRadius: 24, alignItems: "center", marginTop: 16 },
  buttonText: { color: "#160b05", fontWeight: "800", fontSize: 15 }, disabled: { opacity: 0.5 },
  chips: { flexGrow: 0, marginTop: 2 },
  chip: { borderRadius: 20, borderWidth: 1, borderColor: "#413a34", paddingHorizontal: 11, paddingVertical: 8, marginRight: 6, marginBottom: 5, backgroundColor: "#1b1917" },
  chipSelected: { borderColor: "#ff7626", backgroundColor: "#352116" },
  chipText: { color: "#c3bcb6", fontSize: 12 }, chipTextSelected: { color: "#ff914e", fontWeight: "800", fontSize: 12 },
  cameraWrap: { overflow: "hidden", borderRadius: 12, backgroundColor: "#171615", alignItems: "center", paddingBottom: 12, marginTop: 10 },
  camera: { width: "100%", height: 320 }, cancel: { color: "#f5f2ef", marginTop: 12 },
  empty: { textAlign: "center", color: "#9d958e", padding: 30 },
  queueItem: { backgroundColor: "#171615", borderWidth: 1, borderColor: "#302b27", borderRadius: 14, padding: 13, marginTop: 9 },
  queueTitle: { color: "#f5f2ef", fontWeight: "700" }, queueState: { color: "#ff914e", fontSize: 11, fontWeight: "800", marginTop: 5 },
  queueMessage: { color: "#c3bcb6", fontSize: 12, marginTop: 4 }, help: { color: "#9d958e", fontSize: 11, marginTop: 6 },
  footnote: { color: "#9d958e", fontSize: 11, marginTop: 22, textAlign: "center" }
});
