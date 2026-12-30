import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  StyleSheet,
} from "react-native";

import { API_URL } from "@/services/api";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { auth } from "../../firebaseConfig";
import { getAuthHeaders } from "../../utils/authHeaders";
import { logScreenView } from "../../utils/analytics";
import { useTheme } from "../../theme/ThemeContext";
import type { ThemeColors } from "../../theme/colors";
import {
  CourseTabs,
  CourseTab,
  FlashcardList,
  QuizList,
  SummaryCard,
} from "../course/CourseContent";
import { useScreenInsets } from "../navigation/constants";
import { appAlert } from '../../utils/appAlert';
import { offerPlans, openPlans } from '../../utils/upgradePrompt';
import { errorMessage, fetchWithTimeout, readJsonOrThrow } from '../../utils/network';
import { dismissImportJob, startBackgroundImport, useImportJobs } from '../../utils/importJobs';

// Même limite que le backend (MAX_PDF_BYTES).
const MAX_FILE_BYTES = 20 * 1024 * 1024;


const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
// Au-delà, les quotas d'import du jour seraient de toute façon atteints.
const MAX_FILES = 10;

const ACCEPTED_TYPES = ["application/pdf", DOCX, PPTX, "image/jpeg", "image/png", "image/webp"];

type Difficulty = "facile" | "normal" | "difficile";

const DIFFICULTIES: { value: Difficulty; label: string; hint: string }[] = [
  { value: "facile", label: "Facile", hint: "Notions principales, réponses évidentes à éliminer" },
  { value: "normal", label: "Normal", hint: "Connaissances et compréhension" },
  { value: "difficile", label: "Difficile", hint: "Cas cliniques et pièges d’examen" },
];

type PickedFile = { uri: string; name: string; size?: number | null; mimeType: string };

const formatSize = (bytes?: number | null) =>
  bytes ? `${(bytes / 1024 / 1024).toFixed(2).replace(".", ",")} Mo` : "";

const fileIcon = (mimeType: string): keyof typeof Ionicons.glyphMap =>
  mimeType.startsWith("image/") ? "image" : mimeType === PPTX ? "easel" : "document-text";

/** Type MIME à envoyer : celui du sélecteur, sinon déduit de l'extension. */
function guessMimeType(name: string, mimeType?: string | null): string {
  if (mimeType && ACCEPTED_TYPES.includes(mimeType)) return mimeType;
  const ext = name.toLowerCase().split(".").pop();
  if (ext === "docx") return DOCX;
  if (ext === "pptx") return PPTX;
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  return "application/pdf";
}

const AI_OUTPUTS = [
  { title: "Un résumé structuré", detail: "titres, définitions, points clés, schémas compris" },
  { title: "Des flashcards", detail: "révisées ensuite en répétition espacée" },
  { title: "Un quiz", detail: "pour vérifier que c’est acquis" },
];

export function UploadCourseScreen() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { top, bottom } = useScreenInsets();

  useEffect(() => {
    logScreenView('UploadCourseScreen');
  }, []);

  const [file, setFile] = useState<PickedFile | null>(null);
  // Plusieurs fichiers choisis d'un coup : chacun devient un import en arrière-plan.
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<CourseTab>("resume");
  const [difficulty, setDifficulty] = useState<Difficulty>("normal");

  const navigation = useNavigation<any>();

  const selectFile = (picked: PickedFile) => {
    if (picked.size && picked.size > MAX_FILE_BYTES) {
      appAlert("Fichier trop lourd", `Ce fichier fait ${formatSize(picked.size)}. La limite est de 20 Mo.`);
      return;
    }
    setFile(picked);
    setData(null);
    setError("");
  };

  const pickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ACCEPTED_TYPES,
        copyToCacheDirectory: true,
        multiple: true,
      });

      if (result.canceled) return;

      const picked = result.assets.map((a) => ({
        uri: a.uri,
        name: a.name,
        size: a.size,
        mimeType: guessMimeType(a.name, a.mimeType),
      }));
      if (picked.length === 1) {
        setFiles([]);
        selectFile(picked[0]);
        return;
      }
      const tooBig = picked.filter((f) => f.size && f.size > MAX_FILE_BYTES);
      const kept = picked.filter((f) => !(f.size && f.size > MAX_FILE_BYTES)).slice(0, MAX_FILES);
      if (tooBig.length) {
        appAlert("Fichiers trop lourds", `Ignorés (plus de 20 Mo) : ${tooBig.map((f) => f.name).join(", ")}`);
      } else if (picked.length > MAX_FILES) {
        appAlert("Trop de fichiers", `Seuls les ${MAX_FILES} premiers seront importés.`);
      }
      setFile(null);
      setData(null);
      setError("");
      setFiles(kept);
    } catch (err) {
      console.error(err);
    }
  };

  const takePhoto = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        appAlert(
          "Accès à l’appareil photo refusé",
          "Autorise l’appareil photo dans les réglages du téléphone pour photographier un cours."
        );
        return;
      }
      const result = await ImagePicker.launchCameraAsync({ quality: 0.7 });
      if (result.canceled) return;

      const photo = result.assets[0];
      selectFile({
        uri: photo.uri,
        name: photo.fileName || `photo-cours-${Date.now()}.jpg`,
        size: photo.fileSize,
        mimeType: guessMimeType(photo.fileName || "photo.jpg", photo.mimeType),
      });
    } catch (err) {
      console.error(err);
      appAlert("Appareil photo indisponible", "Choisis plutôt une photo depuis tes fichiers.");
    }
  };

  /** Lance un import en arrière-plan par fichier, puis revient en arrière. */
  const handleGenerateMany = async () => {
    const user = auth.currentUser;
    if (!user || files.length === 0) return;
    setLoading(true);
    setError("");
    let started = 0;
    const skipped: string[] = [];
    let stopReason = "";
    let upgrade = false;
    for (const f of files) {
      const formData = new FormData();
      formData.append("file", { uri: f.uri, name: f.name, type: f.mimeType } as any);
      formData.append("difficulty", difficulty);
      try {
        const res = await startBackgroundImport(user, formData, f.name);
        if ("duplicate" in res) skipped.push(`${f.name} (déjà importé)`);
        else started += 1;
      } catch (err) {
        stopReason = errorMessage(err, "Import impossible.");
        upgrade = !!(err as { upgrade?: boolean }).upgrade;
        // Quota ou réseau : les fichiers suivants échoueraient aussi.
        break;
      }
    }
    setLoading(false);
    const lines = [
      started ? `${started} cours en cours de génération : une notification te prévient pour chacun.` : "",
      skipped.length ? `Ignorés : ${skipped.join(", ")}.` : "",
      stopReason ? `Arrêté : ${stopReason}` : "",
    ].filter(Boolean);
    appAlert(started ? "Imports lancés" : "Aucun import lancé", lines.join("\n\n"), [
      { text: "OK", onPress: () => started && navigation.goBack() },
      ...(upgrade ? [{ text: "Voir les offres", onPress: openPlans }] : []),
    ]);
  };

  const removeFile = () => {
    setFile(null);
    setData(null);
    setError("");
  };

  /**
   * replaceId : régénère ce cours au lieu d'en créer un.
   * keepDuplicate : importe quand même un document déjà importé.
   */
  // Import suivi par cet écran : la génération continue même si on le quitte.
  const [jobId, setJobId] = useState<string | null>(null);
  const job = useImportJobs().find((j) => j.jobId === jobId);

  useEffect(() => {
    if (!job || job.status === "processing") return;
    setJobId(null);
    dismissImportJob(job.jobId);
    if (job.status === "error") {
      setError(job.error || "La génération a échoué. Réessaie.");
      setLoading(false);
      return;
    }
    // Toujours sur l'écran : on affiche le cours généré.
    (async () => {
      const user = auth.currentUser;
      try {
        if (!user || !job.courseId) throw new Error("cours manquant");
        const res = await fetchWithTimeout(`${API_URL}/api/course/${encodeURIComponent(job.courseId)}`, {
          headers: await getAuthHeaders(user),
        });
        const result = await readJsonOrThrow<any>(res, "Cours introuvable.");
        setData({
          resume: result.summary,
          flashcards: Array.isArray(result.flashcards) ? result.flashcards : [],
          quiz: Array.isArray(result.quiz) ? result.quiz : [],
          courseId: result.id,
          courseName: result.nom,
        });
        setActiveTab("resume");
      } catch (err) {
        setError(errorMessage(err, "Le cours est prêt, retrouve-le dans « Mes cours »."));
      } finally {
        setLoading(false);
      }
    })();
  }, [job?.status]);

  const handleGenerate = async (options: { replaceId?: string; keepDuplicate?: boolean } = {}) => {
    if (!file) return;

    const user = auth.currentUser;
    if (!user) {
      appAlert("Session expirée", "Reconnecte-toi pour importer un cours.");
      return;
    }

    try {
      setLoading(true);
      setError("");

      const formData = new FormData();
      formData.append("file", {
        uri: file.uri,
        name: file.name,
        type: file.mimeType,
      } as any);

      formData.append("difficulty", difficulty);

      // « Régénérer » remplace le cours déjà créé au lieu d'en ajouter un second.
      const replaceId = options.replaceId ?? data?.courseId;
      if (replaceId) formData.append("replace_course_id", replaceId);
      if (options.keepDuplicate) formData.append("on_duplicate", "keep");

      const started = await startBackgroundImport(user, formData, file.name);
      if ("duplicate" in started) {
        setLoading(false);
        askAboutDuplicate(started.duplicate.courseId, started.duplicate.courseName);
        return;
      }
      setJobId(started.job.jobId);
    } catch (err) {
      setError(errorMessage(err, "La génération a échoué. Réessaie."));
      setLoading(false);
      if ((err as { upgrade?: boolean }).upgrade) offerPlans((err as Error).message);
    }
  };

  // Document déjà importé (F52) : rien n'a été généré, l'utilisateur choisit.
  const askAboutDuplicate = (courseId: string, courseName: string) => {
    appAlert("Cours déjà importé", `Tu as déjà importé ce document : « ${courseName} ».`, [
      {
        text: "Ouvrir le cours",
        onPress: () => navigation.navigate("CourseDetail", { courseId }),
      },
      {
        text: "Le remplacer",
        style: "destructive",
        onPress: () => handleGenerate({ replaceId: courseId }),
      },
      {
        text: "Garder les deux",
        onPress: () => handleGenerate({ keepDuplicate: true }),
      },
      { text: "Annuler", style: "cancel" },
    ]);
  };

  const generateLabel = loading
    ? "Analyse du document…"
    : data
    ? "Régénérer le contenu"
    : "Générer le contenu";

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: top, paddingBottom: bottom + 110 }]} showsVerticalScrollIndicator={false}>
        {/* HEADER */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => navigation.goBack()}
            accessibilityLabel="Retour"
            accessibilityRole="button"
          >
            <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
          </TouchableOpacity>

          {data ? (
            <Text style={styles.titleGenerated} accessibilityRole="header">Contenu généré</Text>
          ) : (
            <View style={styles.headerText}>
              <Text style={styles.title} accessibilityRole="header">Importer un cours</Text>
              <Text style={styles.subtitle}>Cours ou photo → résumé, flashcards & quiz IA</Text>
            </View>
          )}
        </View>

        {!data && (
          <>
            {/* ZONE D'IMPORT : entièrement cliquable */}
            <TouchableOpacity
              style={styles.dropZone}
              onPress={pickDocument}
              accessibilityRole="button"
              accessibilityLabel={file ? "Changer de fichier" : "Choisir un fichier"}
              disabled={loading}
            >
              <View style={styles.dropIcon}>
                <Ionicons name="cloud-upload-outline" size={30} color={colors.primaryDark} />
              </View>
              <Text style={styles.dropTitle}>{file ? "Changer de fichier" : "Choisir un fichier"}</Text>
              <Text style={styles.dropHint}>PDF, Word, PowerPoint ou image · 20 Mo max</Text>
            </TouchableOpacity>

            {/* PHOTO D'UN POLY OU D'UNE DIAPO */}
            <TouchableOpacity
              style={styles.photoButton}
              onPress={takePhoto}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel="Prendre en photo une page de cours"
            >
              <Ionicons name="camera-outline" size={20} color={colors.primaryText} />
              <Text style={styles.photoButtonText}>Prendre une page en photo</Text>
            </TouchableOpacity>

            {/* FICHIER SÉLECTIONNÉ */}
            {file && (
              <View style={styles.fileCard}>
                <View style={styles.fileIcon}>
                  <Ionicons name={fileIcon(file.mimeType)} size={22} color={colors.success} />
                </View>
                <View style={styles.fileInfo}>
                  <Text style={styles.fileName} numberOfLines={1}>{file.name}</Text>
                  <Text style={styles.fileSize}>{formatSize(file.size)} · prêt à être analysé</Text>
                </View>
                <TouchableOpacity
                  style={styles.removeBtn}
                  onPress={removeFile}
                  disabled={loading}
                  accessibilityRole="button"
                  accessibilityLabel="Retirer le fichier"
                >
                  <Ionicons name="close" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>
            )}

            {/* PLUSIEURS FICHIERS */}
            {files.length > 0 && (
              <View style={styles.multiList}>
                <Text style={styles.infoTitle}>{files.length} fichiers sélectionnés</Text>
                {files.map((f, i) => (
                  <View key={`${f.uri}-${i}`} style={styles.fileCard}>
                    <View style={styles.fileIcon}>
                      <Ionicons name={fileIcon(f.mimeType)} size={22} color={colors.success} />
                    </View>
                    <View style={styles.fileInfo}>
                      <Text style={styles.fileName} numberOfLines={1}>{f.name}</Text>
                      <Text style={styles.fileSize}>{formatSize(f.size)}</Text>
                    </View>
                    <TouchableOpacity
                      style={styles.removeBtn}
                      onPress={() => setFiles(files.filter((_, j) => j !== i))}
                      disabled={loading}
                      accessibilityRole="button"
                      accessibilityLabel={`Retirer ${f.name}`}
                    >
                      <Ionicons name="close" size={18} color={colors.textSecondary} />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}

            {/* DIFFICULTÉ DU QUIZ */}
            <View style={styles.difficultyCard}>
              <Text style={styles.infoTitle}>Difficulté du quiz</Text>
              <View style={styles.segment} accessibilityRole="radiogroup">
                {DIFFICULTIES.map((d) => {
                  const active = d.value === difficulty;
                  return (
                    <TouchableOpacity
                      key={d.value}
                      style={[styles.segmentItem, active && styles.segmentItemActive]}
                      onPress={() => setDifficulty(d.value)}
                      disabled={loading}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: active }}
                      accessibilityHint={d.hint}
                    >
                      <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{d.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.infoItemDetail}>
                {DIFFICULTIES.find((d) => d.value === difficulty)?.hint}
              </Text>
            </View>

            {/* CE QUE L'IA VA GÉNÉRER */}
            <View style={styles.infoCard}>
              <Text style={styles.infoTitle}>L’IA va générer</Text>
              {AI_OUTPUTS.map((item) => (
                <View key={item.title} style={styles.infoRow}>
                  <Ionicons name="checkmark-circle" size={20} color={colors.success} />
                  <View style={styles.infoText}>
                    <Text style={styles.infoItemTitle}>{item.title}</Text>
                    <Text style={styles.infoItemDetail}>{item.detail}</Text>
                  </View>
                </View>
              ))}
            </View>
          </>
        )}

        {/* GÉNÉRATION EN COURS : l'utilisateur peut quitter l'écran */}
        {loading && !!jobId && (
          <View style={styles.backgroundCard} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.primaryDark} />
            <View style={styles.backgroundText}>
              <Text style={styles.backgroundTitle}>Génération en cours…</Text>
              <Text style={styles.backgroundDetail}>
                Ça peut prendre une minute. Tu peux quitter cet écran : une notification te prévient quand le cours est prêt.
              </Text>
              <TouchableOpacity
                onPress={() => navigation.goBack()}
                style={styles.backgroundLink}
                accessibilityRole="button"
              >
                <Text style={styles.backgroundLinkText}>Continuer ailleurs</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* ERREUR */}
        {!!error && (
          <View style={styles.errorCard} accessibilityLiveRegion="polite">
            <Ionicons name="alert-circle" size={20} color={colors.dangerText} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {/* RÉSULTAT */}
        {data && (
          <>
            <View style={styles.savedBanner} accessibilityLiveRegion="polite">
              <View style={styles.savedIcon}>
                <Ionicons name="checkmark" size={16} color={colors.onAction} />
              </View>
              <View style={styles.savedText}>
                <Text style={styles.savedTitle}>Cours enregistré</Text>
                <Text style={styles.savedDetail}>Retrouve-le dans tes stats, rubrique « Mes cours ».</Text>
              </View>
              {data.courseId ? (
                <TouchableOpacity
                  onPress={() => navigation.navigate("CourseDetail", { courseId: data.courseId })}
                  style={styles.savedLink}
                  accessibilityRole="link"
                  accessibilityLabel="Voir le cours dans Mes cours"
                >
                  <Text style={styles.savedLinkText}>Voir</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <Text style={styles.courseTitle}>{data.courseName}</Text>
            <View style={styles.metaRow}>
              <Ionicons name="document-outline" size={16} color={colors.textSecondary} />
              <Text style={styles.metaText} numberOfLines={1}>
                {file?.name} · {data.flashcards.length} flashcards · 1 quiz
              </Text>
            </View>

            <CourseTabs value={activeTab} onChange={setActiveTab} />

            {activeTab === "resume" && <SummaryCard html={data.resume} />}
            {activeTab === "flashcards" && <FlashcardList cards={data.flashcards} />}
            {activeTab === "quiz" && <QuizList questions={data.quiz} mode="answer" />}
          </>
        )}
      </ScrollView>

      {/* BARRE D'ACTIONS FIXE */}
      <View style={[styles.actionBar, { paddingBottom: bottom + 12 }]}>
        {data ? (
          <>
            <TouchableOpacity
              style={[styles.secondaryBtn, loading && styles.btnDisabled]}
              onPress={() => handleGenerate()}
              disabled={loading}
              accessibilityRole="button"
              accessibilityLabel="Régénérer le contenu"
            >
              {loading ? (
                <ActivityIndicator color={colors.primaryText} accessibilityLabel="Génération en cours" />
              ) : (
                <Ionicons name="sync-outline" size={18} color={colors.primaryText} />
              )}
              <Text style={styles.secondaryBtnText}>{loading ? "Analyse…" : "Régénérer"}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => navigation.navigate("Revision", { courseId: data.courseId })}
              accessibilityRole="button"
            >
              <Ionicons name="play" size={18} color={colors.onAction} />
              <Text style={styles.primaryBtnText}>Réviser ce cours</Text>
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity
            style={[styles.primaryBtn, ((!file && files.length === 0) || loading) && styles.btnDisabled]}
            onPress={() => (files.length > 0 ? handleGenerateMany() : handleGenerate())}
            disabled={(!file && files.length === 0) || loading}
            accessibilityRole="button"
            accessibilityLabel={files.length > 0 && !loading ? `Importer ${files.length} cours` : generateLabel}
            accessibilityState={{ disabled: !file || loading, busy: loading }}
          >
            {loading ? (
              <ActivityIndicator color={colors.onAction} accessibilityLabel="Génération en cours" />
            ) : (
              <Ionicons name="flash-outline" size={20} color={colors.onAction} />
            )}
            <Text style={styles.primaryBtnText}>
              {files.length > 0 && !loading ? `Importer ${files.length} cours` : generateLabel}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

/* ---------------- STYLE ---------------- */

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },

    content: {
      paddingHorizontal: 20,
      gap: 16,
    },

    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginBottom: 4,
    },

    backBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
    },

    headerText: {
      flex: 1,
      gap: 4,
    },

    title: {
      fontSize: 22,
      fontWeight: "700",
      color: colors.textPrimary,
    },

    titleGenerated: {
      flex: 1,
      fontSize: 20,
      fontWeight: "700",
      color: colors.textPrimary,
    },

    subtitle: {
      fontSize: 14,
      color: colors.textSecondary,
    },

    dropZone: {
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 20,
      paddingVertical: 28,
      borderRadius: 20,
      borderWidth: 1.5,
      borderStyle: "dashed",
      borderColor: colors.primary,
      backgroundColor: colors.tintPrimary,
    },

    dropIcon: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },

    dropTitle: {
      fontSize: 17,
      fontWeight: "600",
      color: colors.primaryText,
    },

    dropHint: {
      fontSize: 13,
      color: colors.textSecondary,
      textAlign: "center",
    },

    multiList: {
      gap: 10,
    },

    photoButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
      minHeight: 52,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },

    photoButtonText: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.primaryText,
    },

    fileCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingLeft: 14,
      paddingRight: 8,
      paddingVertical: 12,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },

    fileIcon: {
      width: 44,
      height: 44,
      borderRadius: 12,
      backgroundColor: colors.tintSuccess,
      alignItems: "center",
      justifyContent: "center",
    },

    fileInfo: {
      flex: 1,
      gap: 2,
    },

    fileName: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.textPrimary,
    },

    fileSize: {
      fontSize: 13,
      color: colors.textSecondary,
    },

    removeBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
    },

    infoCard: {
      gap: 12,
      padding: 18,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },

    difficultyCard: {
      gap: 10,
      padding: 18,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },

    segment: {
      flexDirection: "row",
      gap: 4,
      padding: 4,
      borderRadius: 12,
      backgroundColor: colors.surfaceAlt,
    },

    segmentItem: {
      flex: 1,
      minHeight: 40,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 9,
    },

    segmentItemActive: {
      backgroundColor: colors.surface,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.08,
      shadowRadius: 3,
      elevation: 2,
    },

    segmentText: {
      fontSize: 14,
      fontWeight: "500",
      color: colors.textSecondary,
    },

    segmentTextActive: {
      fontWeight: "600",
      color: colors.primaryText,
    },

    infoTitle: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.textPrimary,
    },

    infoRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 10,
    },

    infoText: {
      flex: 1,
      gap: 1,
    },

    infoItemTitle: {
      fontSize: 14,
      fontWeight: "500",
      color: colors.textPrimary,
    },

    infoItemDetail: {
      fontSize: 13,
      color: colors.textSecondary,
    },

    backgroundCard: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
      padding: 16,
      borderRadius: 16,
      backgroundColor: colors.tintPrimary,
    },

    backgroundText: {
      flex: 1,
      gap: 4,
    },

    backgroundTitle: {
      fontSize: 15,
      fontWeight: "700",
      color: colors.primaryText,
    },

    backgroundDetail: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.primaryText,
    },

    backgroundLink: {
      alignSelf: "flex-start",
      minHeight: 40,
      justifyContent: "center",
    },

    backgroundLinkText: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.primaryText,
      textDecorationLine: "underline",
    },

    errorCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 14,
      borderRadius: 14,
      backgroundColor: colors.tintDanger,
    },

    errorText: {
      flex: 1,
      fontSize: 14,
      fontWeight: "500",
      color: colors.dangerText,
    },

    savedBanner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderRadius: 14,
      backgroundColor: colors.tintSuccess,
    },

    savedIcon: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.success,
      alignItems: "center",
      justifyContent: "center",
    },

    savedText: {
      flex: 1,
      gap: 2,
    },

    savedTitle: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.successText,
    },

    savedDetail: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.successText,
    },

    savedLink: {
      minHeight: 44,
      justifyContent: "center",
      paddingLeft: 4,
    },

    savedLinkText: {
      fontSize: 14,
      fontWeight: "700",
      color: colors.successText,
    },

    courseTitle: {
      fontSize: 24,
      lineHeight: 30,
      fontWeight: "700",
      color: colors.textPrimary,
    },

    metaRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginTop: -8,
    },

    metaText: {
      flex: 1,
      fontSize: 13,
      fontWeight: "500",
      color: colors.textSecondary,
    },

    actionBar: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      flexDirection: "row",
      gap: 12,
      paddingHorizontal: 20,
      paddingTop: 14,
      backgroundColor: colors.surface,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },

    primaryBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
      paddingHorizontal: 12,
      paddingVertical: 16,
      borderRadius: 14,
      backgroundColor: colors.action,
    },

    primaryBtnText: {
      fontSize: 16,
      fontWeight: "600",
      color: colors.onAction,
    },

    secondaryBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 15,
      borderRadius: 14,
      borderWidth: 1.5,
      borderColor: colors.primaryDark,
      backgroundColor: colors.surface,
    },

    secondaryBtnText: {
      fontSize: 15,
      fontWeight: "600",
      color: colors.primaryText,
    },

    btnDisabled: {
      opacity: 0.5,
    },
  });
}
