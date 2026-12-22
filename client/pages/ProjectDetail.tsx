import { useMyRole } from "@/hooks/useMyRole";
import React from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { AppLayout } from "@/components/AppLayout";
import { SafeGoogleMapComponent } from "@/components/GoogleMaps/SafeGoogleMapComponent";
import { ImageWithFallback } from "@/components/ImageWithFallback";
import { StreetView } from "@/components/StreetView";
import { PhotoActionMenu } from "@/components/PhotoActionMenu";
import {
  ArrowLeft,
  Edit,
  Share,
  Trash2,
  MapPin,
  CalendarDays,
  Tag,
  Download,
  ExternalLink,
  Images,
  MoreVertical,
  Plus,
  Phone,
  Star,
  CheckCircle,
  Clock,
  User,
  MessageSquare,
  Video,
  HardDrive,
  FileText,
  Calendar,
  UserPlus,
  AtSign,
  Smartphone,
  Monitor,
  Mail,
  ChevronDown,
  Sparkles,
  Lock,
  X,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { Link, useParams, useNavigate } from "react-router-dom";
import { useEffect, useState, useRef, useCallback } from "react";
import { toast } from "sonner";
import { getCurrentUser as getAuthUser } from "@/lib/auth";
import { aiApi, aiErrorMessage } from "@/lib/api";
import {
  changedEntries,
  formatJobDate,
  jobColumns,
  jobMetadata,
  parseJobTasks,
} from "@/lib/jobRecord";
import { sendReviewRequest, type ReviewRequestDetails } from "@/lib/reviewRequests";
import { contactProblem } from "@/lib/validation";
import { createStreetViewEmbedUrl } from "@/lib/googleMaps";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { compatibleDataService as dataService } from "@/lib/compatibleDataService";
import { supabase } from "@/lib/dataService";
import { getSignedMediaUrl, getSignedMediaUrls } from "@/lib/mediaUrls";
import { ReviewRequest } from "@/components/ReviewRequest";
import { SmartMediaUploader } from "@/components/SmartMediaUploader";

interface TaggedPhoto {
  url: string;
  /** 384px copy the mobile capture pipeline stores beside the original.
   *  Absent on web uploads and older rows — grids fall back to `url`. */
  thumbnailUrl?: string;
  tags: string[];
  uploadedAt: string;
  uploadedBy: string;
  isPrimary?: boolean;
  _dbId?: string;
  media_type?: "image" | "video" | "document";
  mime_type?: string;
  file_size?: number;
  title?: string;
  caption?: string;
  altText?: string;
  description?: string;
}

interface ProjectDocument {
  id: string;
  name: string;
  url: string;
  type: string;
  uploadedAt: string;
  uploadedBy: string;
  size?: number;
}

interface Task {
  id: string;
  title: string;
  completed: boolean;
  assignedTo?: string;
  dueDate?: string;
  dueTime?: string;
  createdAt: string;
  completedAt?: string;
  completedBy?: string;
}

interface ChecklistItem {
  id: string;
  title: string;
  completed: boolean;
  createdAt: string;
  completedAt?: string;
  completedBy?: string;
}

interface ProjectNote {
  id: string;
  content: string;
  createdAt: string;
  createdBy: string;
  updatedAt?: string;
}

interface ActivityLogEntry {
  id: string;
  type: string;
  description: string;
  timestamp: string;
  userId: string;
  userName: string;
  platform: "mobile" | "web";
  details?: any;
}

interface Project {
  id: string;
  name: string;
  description: string;
  address: string;
  streetAddress?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  gpsLat?: string;
  gpsLng?: string;
  streetViewUrl?: string; // Store Street View URL to avoid repeated API calls
  hasStreetView?: boolean; // Track if Street View is available
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  mobilePhone?: string;
  additionalPhones?: string[];
  keywords: string[];
  tags: string[];
  metadata?: any;
  photos: TaggedPhoto[] | string[];
  videos?: TaggedPhoto[];
  documents: ProjectDocument[];
  tasks: Task[];
  checklist: ChecklistItem[];
  notes: ProjectNote[];
  activityLog: ActivityLogEntry[];
  primaryPhotoId?: string;
  createdAt: string;
  updatedAt: string;
  status?: string;
  completedDate?: string;
  startDate?: string;
  completionDate?: string;
}


export default function ProjectDetail() {
  const { canWrite } = useMyRole();
  const { id } = useParams();
  const navigate = useNavigate();
  const [project, setProject] = useState<Project | null>(null);
  // The newest version of the job, including edits React has not rendered yet.
  // Saves are computed against this so two edits in one handler both stick.
  const latestProject = useRef<Project | null>(null);
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const [isLoadingProject, setIsLoadingProject] = useState(true);
  // Set when the load itself failed, which is a different thing from the job
  // not existing — the two get different screens below.
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
  const [editingPhoto, setEditingPhoto] = useState<TaggedPhoto | null>(null);
  const [editPhotoTags, setEditPhotoTags] = useState("");
  const [editPhotoDescription, setEditPhotoDescription] = useState("");
  const [isSavingPhoto, setIsSavingPhoto] = useState(false);
  const [activityPage, setActivityPage] = useState(0);
  const [activeTab, setActiveTab] = useState("overview");
  const [selectedPhotos, setSelectedPhotos] = useState<number[]>([]);
  const [showAddTask, setShowAddTask] = useState(false);
  const [showAddChecklist, setShowAddChecklist] = useState(false);
  const [showAddNote, setShowAddNote] = useState(false);
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState<string | null>(null);
  const [editingChecklistItem, setEditingChecklistItem] = useState<
    string | null
  >(null);
  const [newNote, setNewNote] = useState("");
  const [newTask, setNewTask] = useState({
    title: "",
    assignedTo: "",
    dueDate: "",
    dueTime: "",
  });
  const [newChecklistItem, setNewChecklistItem] = useState("");
  const [newKeyword, setNewKeyword] = useState("");
  const [showAddKeyword, setShowAddKeyword] = useState(false);
  const [newTag, setNewTag] = useState("");
  const [showAddTag, setShowAddTag] = useState(false);
  const [renamingDocId, setRenamingDocId] = useState<string | null>(null);
  const [renameDocValue, setRenameDocValue] = useState("");
  // Inline field editing
  const [editingName, setEditingName] = useState(false);
  const [editNameValue, setEditNameValue] = useState("");
  const [editingDescription, setEditingDescription] = useState(false);
  const [editDescriptionValue, setEditDescriptionValue] = useState("");
  const [isRewritingDescription, setIsRewritingDescription] = useState(false);
  const [editingAddress, setEditingAddress] = useState(false);
  const [editAddressValue, setEditAddressValue] = useState("");
  const [editingContact, setEditingContact] = useState(false);
  const [editContactName, setEditContactName] = useState("");
  const [editContactPhone, setEditContactPhone] = useState("");
  const [editContactEmail, setEditContactEmail] = useState("");
  const [mentionQuery, setMentionQuery] = useState("");
  const [showMentionDropdown, setShowMentionDropdown] = useState(false);
  const [staffUsers, setStaffUsers] = useState<{ id: string; name: string; email: string }[]>([]);
  const [showReviewRequest, setShowReviewRequest] = useState(false);
  const [showMediaUploader, setShowMediaUploader] = useState(false);
  const [showDocumentUploader, setShowDocumentUploader] = useState(false);
  const documentInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load real staff/users from Supabase
  useEffect(() => {
    const loadUsers = async () => {
      try {
        const { data } = await supabase
          .from("users")
          .select("id, name, email")
          // Super admins are not assignable team members for a business.
          .neq("role", "super_admin")
          .order("name", { ascending: true });
        if (data && data.length > 0) {
          setStaffUsers(data.map((u: any) => ({ id: u.id, name: u.name || u.email, email: u.email })));
        }
      } catch (err) {
        console.error("Failed to load staff users:", err);
      }
    };
    loadUsers();
  }, []);

  useEffect(() => {
    latestProject.current = project;
  }, [project]);

  const loadProject = useCallback(async () => {
      setIsLoadingProject(true);
      setLoadError(null);
      try {
        const foundProject = (id ? await dataService.getProject(id) : null) as any;
        if (foundProject) {
          // Load media and documents from database
          const [dbMedia, dbDocuments] = await Promise.all([
            dataService.getProjectPhotos(foundProject.id),
            dataService.getProjectDocuments(foundProject.id),
          ]);

          // Media lives in the private `media` bucket: resolve signed display
          // URLs for originals + thumbnails up front (one batched call).
          const signed = await getSignedMediaUrls([
            ...dbMedia.map((m: any) => m.file_path),
            ...dbMedia.map((m: any) => m.metadata?.thumbnail_path),
            ...dbDocuments.map((d: any) => d.file_path),
          ]);

          // Convert ProjectMedia objects to TaggedPhoto format
          const convertedPhotos: TaggedPhoto[] = dbMedia.map((media: any) => ({
            url: signed[media.file_path] || media.file_path,
            thumbnailUrl: signed[media.metadata?.thumbnail_path] || undefined,
            tags: media.metadata?.tags || [],
            title: media.metadata?.title || undefined,
            caption: media.metadata?.caption || undefined,
            altText: media.metadata?.alt_text || undefined,
            description: media.description || undefined,
            // Prefer the real capture time (mobile records it in metadata even
            // for photos synced days later); the captured_at column is a
            // pending migration.
            uploadedAt:
              media.captured_at || media.metadata?.captured_at || media.created_at,
            // Display names live in metadata: mobile writes uploaded_by_name,
            // older web uploads wrote uploadedBy. The uploaded_by column is an
            // auth user id, not something to print.
            uploadedBy:
              media.metadata?.uploaded_by_name || media.metadata?.uploadedBy || "Unknown",
            isPrimary: media.is_featured,
            media_type: media.media_type || "image",
            mime_type: media.mime_type,
            file_size: media.file_size,
            // Keep reference to DB media ID for deletion
            _dbId: media.id,
          }));

          // Extract address from client_contact (where EditProject stores it)
          const clientContact = (foundProject as any).client_contact || {};
          // metadata.address is an OBJECT ({street, city, state, zipCode, …})
          // on jobs created by the mobile app and by AdminAddProject — format
          // it into a display string, never render it raw (React throws on
          // object children).
          const metaAddress = foundProject.metadata?.address;
          const formattedMetaAddress =
            metaAddress && typeof metaAddress === "object"
              ? [
                  metaAddress.street,
                  metaAddress.city,
                  [metaAddress.state, metaAddress.zipCode].filter(Boolean).join(" "),
                ]
                  .filter(Boolean)
                  .join(", ")
              : metaAddress || "";
          // metadata.notes is a plain STRING on mobile-created jobs (the New
          // Job form's notes field); this page stores notes as an array of
          // note objects. Wrap the string as a single imported note so it
          // shows up — and so addNote's array spread can't shatter it into
          // per-character entries.
          const rawNotes = foundProject.metadata?.notes ?? foundProject.notes;
          const normalizedNotes = Array.isArray(rawNotes)
            ? rawNotes
            : typeof rawNotes === "string" && rawNotes.trim()
              ? [
                  {
                    id: "imported",
                    content: rawNotes,
                    createdAt: foundProject.created_at || new Date().toISOString(),
                    createdBy: "Mobile",
                  },
                ]
              : [];
          const metadata = foundProject.metadata || {};
          const lat = Number(metaAddress?.coordinates?.lat ?? metadata.gps_lat);
          const lng = Number(metaAddress?.coordinates?.lng ?? metadata.gps_lng);
          const coordinates = lat && lng ? { lat, lng } : null;
          const streetViewUrl =
            coordinates && metadata.street_view_available !== false
              ? createStreetViewEmbedUrl(coordinates)
              : "";
          // Ensure all required arrays exist
          const projectWithDefaults: Project = {
            ...(foundProject as any),
            address: foundProject.address || clientContact.address || formattedMetaAddress || "",
            notes: normalizedNotes,
            activityLog: Array.isArray(metadata.activity_log) ? metadata.activity_log : [],
            tasks: parseJobTasks(foundProject.tasks),
            checklist: Array.isArray(metadata.checklist) ? metadata.checklist : [],
            createdAt: foundProject.created_at,
            updatedAt: foundProject.updated_at,
            startDate:
              foundProject.timeline?.start_date || foundProject.started_at || undefined,
            completionDate: foundProject.timeline?.end_date || undefined,
            customerName: clientContact.name || undefined,
            customerPhone: clientContact.phone || undefined,
            customerEmail: clientContact.email || undefined,
            gpsLat: coordinates ? String(coordinates.lat) : undefined,
            gpsLng: coordinates ? String(coordinates.lng) : undefined,
            hasStreetView: !!streetViewUrl,
            streetViewUrl: streetViewUrl || undefined,
            keywords: foundProject.metadata?.keywords || foundProject.keywords || [],
            tags: foundProject.metadata?.tags || [],
            photos: convertedPhotos.length > 0 ? convertedPhotos : [],
            documents: dbDocuments.map((doc: any) => ({
              id: doc.id,
              name: doc.original_name || doc.filename,
              url: signed[doc.file_path] || doc.file_path,
              type: doc.mime_type || "application/octet-stream",
              size: doc.file_size,
              uploadedAt: doc.created_at,
              // Only an account id is stored for documents, so there is no name to show.
              uploadedBy: "",
            })),
            additionalPhones: clientContact.additional_phones || foundProject.additionalPhones || [],
          };
          latestProject.current = projectWithDefaults;
          setProject(projectWithDefaults);
        }
      } catch (error) {
        // A failed load is NOT a deleted job — without this the page fell
        // through to the "Job Not Found" screen and told the user their job
        // was gone whenever the network hiccuped.
        console.error("Error loading project:", error);
        setLoadError(
          error instanceof Error ? error.message : "Could not load this job.",
        );
      } finally {
        setIsLoadingProject(false);
      }
  }, [id]);

  useEffect(() => {
    loadProject();
  }, [loadProject]);

  const getCurrentUser = (): { id: string; name: string; platform: "mobile" | "web" } => {
    const authUser = getAuthUser();
    return {
      id: authUser ? String(authUser.id) : "unknown",
      name: authUser?.name || authUser?.email || "Unknown",
      platform: navigator.userAgent.includes("Mobile") ? "mobile" : "web",
    };
  };

  const newActivityEntry = (
    type: string,
    description: string,
    details?: any,
  ): ActivityLogEntry => {
    const user = getCurrentUser();
    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type,
      description,
      timestamp: new Date().toISOString(),
      userId: user.id,
      userName: user.name,
      platform: user.platform,
      details,
    };
  };

  const addActivityLogEntry = (type: string, description: string, details?: any) => {
    const current = latestProject.current;
    if (!project || !current) return;
    void updateProject({
      ...project,
      activityLog: [
        newActivityEntry(type, description, details),
        ...(current.activityLog || []),
      ],
    });
  };

  const getPhotoUrl = (photo: TaggedPhoto | string): string => {
    return typeof photo === "string" ? photo : photo.url;
  };

  const getPhotoTags = (photo: TaggedPhoto | string): string[] => {
    return typeof photo === "string" ? [] : photo.tags;
  };

  const markProjectCompleted = async () => {
    if (!project) return;

    const { noindex, ...metadata } = project.metadata || {};
    const saved = await updateProject({
      ...project,
      completed_at: new Date().toISOString(),
      status: "completed",
      // A job shared before it was finished is kept out of search results
      // until now (see shareProject).
      metadata: metadata.is_public === true ? metadata : project.metadata,
      activityLog: [
        newActivityEntry("project_completed", "Job marked as completed"),
        ...(project.activityLog || []),
      ],
    } as Project);
    if (saved) toast.success("Job marked as completed!");
  };

  const handleDelete = async () => {
    if (confirm("Are you sure you want to delete this job? This cannot be undone.")) {
      if (!id) return;
      try {
        await dataService.deleteProject(id);
        toast.success("Job deleted successfully");
        navigate("/admin/jobs");
      } catch (err: any) {
        const msg = err?.message || (typeof err === "string" ? err : JSON.stringify(err));
        console.error("Delete failed:", msg, err);
        toast.error(`Delete failed: ${msg || "Unknown error"}`);
      }
    }
  };

  const handleShare = () => {
    void shareProject();
  };

  const downloadPhoto = (photoUrl: string, index: number) => {
    const a = document.createElement("a");
    a.href = photoUrl;
    a.download = `${project?.name}-photo-${index + 1}.jpg`;
    a.click();
  };

  const requestGoogleReview = () => {
    setShowReviewRequest(true);
  };

  const handleSendReviewRequest = async (
    method: "sms" | "email" | "both",
    message: string,
    details: ReviewRequestDetails,
  ) => {
    const outcome = await sendReviewRequest(method, message, details);
    if (!outcome.ok) {
      toast.error(outcome.message);
      return;
    }
    addActivityLogEntry(
      "review_requested",
      `Google review requested from ${details.customerName} via ${method}`,
    );
    toast.success(outcome.message);
  };

  const handleMediaFilesReady = async (files: any[]) => {
    if (!project) return;

    try {
      const newPhotos: TaggedPhoto[] = [];
      let uploadedCount = 0;

      // Determine if there's already a primary photo among existing photos
      const existingHasPrimary = (project.photos || []).some(
        (p: any) => (typeof p === "object" ? p.isPrimary : false)
      );

      for (const fileWithMetadata of files) {
        try {
          // Extract the actual File object from FileWithMetadata
          const actualFile = fileWithMetadata.file || fileWithMetadata;

          // Parse tags - SmartMediaUploader provides tags as a string
          const tagsArray = typeof fileWithMetadata.tags === "string"
            ? fileWithMetadata.tags.split(",").map((t: string) => t.trim()).filter(Boolean)
            : fileWithMetadata.tags || [];

          // First uploaded photo becomes primary if no primary exists yet
          const shouldBePrimary = !existingHasPrimary && newPhotos.length === 0;

          // Upload to Supabase
          const uploadedMedia = await dataService.uploadProjectPhoto(project.id, actualFile, {
            tags: tagsArray,
            category: fileWithMetadata.category || "progress",
            title: fileWithMetadata.title || undefined,
            caption: fileWithMetadata.caption || undefined,
            alt_text: fileWithMetadata.altText || undefined,
            description: fileWithMetadata.caption || fileWithMetadata.description || "",
            is_featured: shouldBePrimary,
          });

          // If this should be primary, set it as featured in DB
          if (shouldBePrimary && uploadedMedia.id) {
            await dataService.setFeaturedMedia(project.id, uploadedMedia.id);
          }

          newPhotos.push({
            url: (await getSignedMediaUrl(uploadedMedia.file_path)) || uploadedMedia.file_path,
            tags: tagsArray,
            uploadedAt: uploadedMedia.created_at,
            // uploadProjectMedia stamps the signed-in user's name here.
            uploadedBy: uploadedMedia.metadata?.uploaded_by_name || "Unknown",
            isPrimary: shouldBePrimary,
            media_type: uploadedMedia.media_type || "image",
            mime_type: uploadedMedia.mime_type,
            file_size: uploadedMedia.file_size,
            _dbId: uploadedMedia.id,
          });
          uploadedCount++;
        } catch (uploadError) {
          console.error("Error uploading individual photo:", uploadError);
          const fileName = fileWithMetadata.original_name || fileWithMetadata.fileName || "file";
          toast.error(`Failed to upload ${fileName}`);
        }
      }

      if (uploadedCount === 0) {
        toast.error("No photos were uploaded");
        return;
      }

      const updatedProject: Project = {
        ...project,
        photos: [...((project.photos || []) as TaggedPhoto[]), ...newPhotos],
      };

      const currentUser = getCurrentUser();
      const entry: ActivityLogEntry = {
        id: Date.now().toString(),
        type: "photos_added",
        description: `Added ${uploadedCount} photo(s)`,
        timestamp: new Date().toISOString(),
        userId: currentUser.id,
        userName: currentUser.name,
        platform: currentUser.platform,
      };

      const projectWithActivity: Project = {
        ...updatedProject,
        activityLog: [entry, ...(updatedProject.activityLog || [])],
      };

      await updateProject(projectWithActivity);
      setShowMediaUploader(false);
      toast.success(`Successfully uploaded ${uploadedCount} photo(s)`);
    } catch (error) {
      console.error("Error in handleMediaFilesReady:", error);
      toast.error("Failed to upload photos");
    }
  };

  const handleDocumentUpload = async (files: FileList | null) => {
    if (!files || !project) return;

    const fileArray = Array.from(files);
    const uploadedDocs: ProjectDocument[] = [];

    toast.info(`Uploading ${fileArray.length} document(s)…`);

    for (const file of fileArray) {
      try {
        const dbDoc = await dataService.uploadProjectDocument(project.id, file);
        uploadedDocs.push({
          id: dbDoc.id,
          name: dbDoc.original_name || dbDoc.filename,
          url: (await getSignedMediaUrl(dbDoc.file_path)) || dbDoc.file_path,
          type: dbDoc.mime_type || "application/octet-stream",
          size: dbDoc.file_size,
          uploadedAt: dbDoc.created_at,
          uploadedBy: getCurrentUser()?.name || "",
        });
      } catch (err) {
        console.error(`Failed to upload ${file.name}:`, err);
        toast.error(`Failed to upload ${file.name}`);
      }
    }

    if (uploadedDocs.length === 0) return;

    setProject((prev) => prev ? {
      ...prev,
      documents: [...(prev.documents || []), ...uploadedDocs],
    } : prev);

    toast.success(`Added ${uploadedDocs.length} document(s) to the project`);
  };

  const togglePhotoSelection = (index: number) => {
    setSelectedPhotos((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index],
    );
  };

  const selectAllPhotos = () => {
    setSelectedPhotos(
      selectedPhotos.length === project?.photos.length
        ? []
        : Array.from({ length: project?.photos.length || 0 }, (_, i) => i),
    );
  };

  const downloadSelectedPhotos = () => {
    if (!project || selectedPhotos.length === 0) return;

    selectedPhotos.forEach((index) => {
      const photo = project.photos[index];
      const photoUrl = getPhotoUrl(photo);
      downloadPhoto(photoUrl, index);
    });
    addActivityLogEntry(
      "photos_downloaded",
      `Downloaded ${selectedPhotos.length} photos`,
    );
    toast.success(`Downloaded ${selectedPhotos.length} photos`);
    setSelectedPhotos([]);
  };

  // Note Management Functions
  const addNote = async () => {
    if (!project || !newNote.trim()) return;

    const note: ProjectNote = {
      id: Date.now().toString(),
      content: newNote,
      createdAt: new Date().toISOString(),
      createdBy: getCurrentUser().name,
    };

    const updatedNotes = [note, ...(project.notes || [])];

    if (!(await updateProject({ ...project, notes: updatedNotes }))) return;
    setNewNote("");
    setShowAddNote(false);
    toast.success("Note added successfully");
  };

  const editNote = async (noteId: string, newContent: string) => {
    if (!project || !project.notes || !newContent.trim()) return;

    const updatedNotes = project.notes.map((note) =>
      note.id === noteId
        ? { ...note, content: newContent, updatedAt: new Date().toISOString() }
        : note,
    );

    if (!(await updateProject({ ...project, notes: updatedNotes }))) return;
    setEditingNote(null);
    toast.success("Note updated successfully");
  };

  const deleteNote = async (noteId: string) => {
    if (
      !project ||
      !project.notes ||
      !confirm("Are you sure you want to delete this note?")
    )
      return;

    const updatedNotes = project.notes.filter((note) => note.id !== noteId);

    if (!(await updateProject({ ...project, notes: updatedNotes }))) return;
    toast.success("Note deleted successfully");
  };

  // Task Management Functions
  const addTask = () => {
    if (!project || !newTask.title.trim()) return;

    const task: Task = {
      id: Date.now().toString(),
      ...newTask,
      completed: false,
      createdAt: new Date().toISOString(),
    };

    const user = getCurrentUser();
    const entry: ActivityLogEntry = {
      id: Date.now().toString(),
      type: "task_added",
      description: `Task "${task.title}" assigned to ${task.assignedTo || "unassigned"}`,
      timestamp: new Date().toISOString(),
      userId: user.id,
      userName: user.name,
      platform: user.platform,
    };

    const updatedProject = {
      ...project,
      tasks: [...(project.tasks || []), task],
      activityLog: [entry, ...(project.activityLog || [])],
    };

    const save = updateProject(updatedProject);
    setNewTask({ title: "", assignedTo: "", dueDate: "", dueTime: "" });
    setShowAddTask(false);
    void save.then((ok) => ok && toast.success("Task added successfully"));
  };

  const toggleTask = (taskId: string) => {
    if (!project || !project.tasks) return;

    const user = getCurrentUser();
    const task = project.tasks.find((t) => t.id === taskId);
    const updatedTasks = project.tasks.map((task) =>
      task.id === taskId
        ? {
            ...task,
            completed: !task.completed,
            completedAt: !task.completed ? new Date().toISOString() : undefined,
            completedBy: !task.completed ? user.name : undefined,
          }
        : task,
    );

    const entry: ActivityLogEntry = {
      id: Date.now().toString(),
      type: "task_toggled",
      description: `Task "${task?.title}" marked as ${!task?.completed ? "completed" : "incomplete"}`,
      timestamp: new Date().toISOString(),
      userId: user.id,
      userName: user.name,
      platform: user.platform,
    };

    const updatedProject = {
      ...project,
      tasks: updatedTasks,
      activityLog: [entry, ...(project.activityLog || [])],
    };

    updateProject(updatedProject);
  };

  const editTask = (taskId: string, updatedTask: Partial<Task>) => {
    if (!project || !project.tasks) return;

    const updatedTasks = project.tasks.map((task) =>
      task.id === taskId ? { ...task, ...updatedTask } : task,
    );

    void updateProject({ ...project, tasks: updatedTasks });
    addActivityLogEntry("task_edited", `Task "${updatedTask.title}" updated`);
    setEditingTask(null);
    toast.success("Task updated successfully");
  };

  const deleteTask = (taskId: string) => {
    if (
      !project ||
      !project.tasks ||
      !confirm("Are you sure you want to delete this task?")
    )
      return;

    const task = project.tasks.find((t) => t.id === taskId);
    const updatedTasks = project.tasks.filter((task) => task.id !== taskId);

    const user = getCurrentUser();
    const entry: ActivityLogEntry = {
      id: Date.now().toString(),
      type: "task_deleted",
      description: `Task "${task?.title}" deleted`,
      timestamp: new Date().toISOString(),
      userId: user.id,
      userName: user.name,
      platform: user.platform,
    };

    const updatedProject = {
      ...project,
      tasks: updatedTasks,
      activityLog: [entry, ...(project.activityLog || [])],
    };

    const save = updateProject(updatedProject);
    void save.then((ok) => ok && toast.success("Task deleted successfully"));
  };

  // Checklist Management Functions
  const addChecklistItem = () => {
    if (!project || !newChecklistItem.trim()) return;

    const item: ChecklistItem = {
      id: Date.now().toString(),
      title: newChecklistItem,
      completed: false,
      createdAt: new Date().toISOString(),
    };

    const user = getCurrentUser();
    const entry: ActivityLogEntry = {
      id: Date.now().toString(),
      type: "checklist_item_added",
      description: `Checklist item "${item.title}" added`,
      timestamp: new Date().toISOString(),
      userId: user.id,
      userName: user.name,
      platform: user.platform,
    };

    const updatedProject = {
      ...project,
      checklist: [...(project.checklist || []), item],
      activityLog: [entry, ...(project.activityLog || [])],
    };

    const save = updateProject(updatedProject);
    setNewChecklistItem("");
    setShowAddChecklist(false);
    void save.then((ok) => ok && toast.success("Checklist item added"));
  };

  const toggleChecklistItem = (itemId: string) => {
    if (!project || !project.checklist) return;

    const user = getCurrentUser();
    const item = project.checklist.find((i) => i.id === itemId);
    const updatedChecklist = project.checklist.map((item) =>
      item.id === itemId
        ? {
            ...item,
            completed: !item.completed,
            completedAt: !item.completed ? new Date().toISOString() : undefined,
            completedBy: !item.completed ? user.name : undefined,
          }
        : item,
    );

    const entry: ActivityLogEntry = {
      id: Date.now().toString(),
      type: "checklist_item_toggled",
      description: `Checklist item "${item?.title}" marked as ${!item?.completed ? "completed" : "incomplete"}`,
      timestamp: new Date().toISOString(),
      userId: user.id,
      userName: user.name,
      platform: user.platform,
    };

    const updatedProject = {
      ...project,
      checklist: updatedChecklist,
      activityLog: [entry, ...(project.activityLog || [])],
    };

    updateProject(updatedProject);
  };

  const editChecklistItem = (itemId: string, newTitle: string) => {
    if (!project || !project.checklist || !newTitle.trim()) return;

    const updatedChecklist = project.checklist.map((item) =>
      item.id === itemId ? { ...item, title: newTitle } : item,
    );

    void updateProject({ ...project, checklist: updatedChecklist });
    addActivityLogEntry(
      "checklist_item_edited",
      `Checklist item updated to "${newTitle}"`,
    );
    setEditingChecklistItem(null);
    toast.success("Checklist item updated");
  };

  const deleteChecklistItem = (itemId: string) => {
    if (
      !project ||
      !project.checklist ||
      !confirm("Are you sure you want to delete this checklist item?")
    )
      return;

    const item = project.checklist.find((i) => i.id === itemId);
    const updatedChecklist = project.checklist.filter(
      (item) => item.id !== itemId,
    );

    const user = getCurrentUser();
    const entry: ActivityLogEntry = {
      id: Date.now().toString(),
      type: "checklist_item_deleted",
      description: `Checklist item "${item?.title}" deleted`,
      timestamp: new Date().toISOString(),
      userId: user.id,
      userName: user.name,
      platform: user.platform,
    };

    const updatedProject = {
      ...project,
      checklist: updatedChecklist,
      activityLog: [entry, ...(project.activityLog || [])],
    };

    const save = updateProject(updatedProject);
    void save.then((ok) => ok && toast.success("Checklist item deleted"));
  };

  // Mention System Functions
  const handleMentionInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    const cursorPos = e.target.selectionStart;
    const textUpToCursor = value.substring(0, cursorPos);
    const lastAtIndex = textUpToCursor.lastIndexOf("@");

    if (lastAtIndex !== -1) {
      const textAfterAt = textUpToCursor.substring(lastAtIndex + 1);
      if (!textAfterAt.includes(" ") && textAfterAt.length <= 20) {
        setMentionQuery(textAfterAt);
        setShowMentionDropdown(true);
      } else {
        setShowMentionDropdown(false);
      }
    } else {
      setShowMentionDropdown(false);
    }

    setNewNote(value);
  };

  const insertMention = (user: (typeof staffUsers)[0]) => {
    const cursorPos = newNote.lastIndexOf("@" + mentionQuery);
    const beforeMention = newNote.substring(0, cursorPos);
    const afterMention = newNote.substring(cursorPos + mentionQuery.length + 1);

    setNewNote(`${beforeMention}@${user.name} ${afterMention}`);
    setShowMentionDropdown(false);
    setMentionQuery("");
  };

  const startRenameDoc = (doc: ProjectDocument) => {
    setRenamingDocId(doc.id);
    setRenameDocValue(doc.name);
  };

  const saveRenameDoc = async () => {
    if (!project || !renamingDocId || !renameDocValue.trim()) return;
    const newName = renameDocValue.trim();
    const docId = renamingDocId;
    setProject((prev) => prev ? {
      ...prev,
      documents: prev.documents.map((d) => d.id === docId ? { ...d, name: newName } : d),
    } : prev);
    setRenamingDocId(null);
    setRenameDocValue("");
    try {
      const { error } = await supabase.from('job_documents').update({ original_name: newName }).eq('id', docId);
      if (error) throw error;
      toast.success("Document renamed");
    } catch (error) {
      console.error("Error renaming document:", error);
      toast.error("Failed to rename document");
    }
  };

  const cancelRenameDoc = () => {
    setRenamingDocId(null);
    setRenameDocValue("");
  };

  const deleteDocument = async (docId: string) => {
    if (!project || !confirm("Are you sure you want to delete this document?")) return;
    setProject((prev) => prev ? { ...prev, documents: prev.documents.filter((d) => d.id !== docId) } : prev);
    try {
      await dataService.deleteProjectDocument(docId);
      toast.success("Document deleted");
    } catch (error) {
      console.error("Error deleting document:", error);
      toast.error("Failed to delete document");
    }
  };

  const saveFieldEdit = async (field: "name" | "description" | "address", value: string) => {
    if (!project) return;
    const trimmed = value.trim();
    if (field === "name" && !trimmed) {
      toast.error("Enter a job name");
      return;
    }
    const edited: any = { ...project, [field]: trimmed };
    if (field === "address") {
      // Written to BOTH homes: client_contact.address is where this page keeps
      // it, and metadata.address.street is where the mobile app and the Add Job
      // form read it. The saved coordinates belong to the old address.
      const { coordinates, ...address } =
        typeof project.metadata?.address === "object" && project.metadata.address !== null
          ? project.metadata.address
          : ({} as any);
      edited.client_contact = { ...((project as any).client_contact || {}), address: trimmed };
      edited.metadata = {
        ...(project.metadata || {}),
        address: { ...address, street: trimmed },
      };
      edited.gpsLat = undefined;
      edited.gpsLng = undefined;
      edited.streetViewUrl = undefined;
      edited.hasStreetView = false;
    }
    if (await updateProject(edited)) toast.success("Saved");
  };

  const saveContactEdit = async () => {
    if (!project) return;
    const contact = {
      name: editContactName.trim(),
      phone: editContactPhone.trim(),
      email: editContactEmail.trim(),
    };
    const problem = contactProblem(contact);
    if (problem) {
      toast.error(problem);
      return;
    }
    const saved = await updateProject({
      ...project,
      client_contact: { ...((project as any).client_contact || {}), ...contact },
      customerName: contact.name || undefined,
      customerPhone: contact.phone || undefined,
      customerEmail: contact.email || undefined,
    } as any);
    if (!saved) return;
    setEditingContact(false);
    toast.success("Customer details saved");
  };

  const addKeyword = async () => {
    if (!project || !newKeyword.trim()) return;
    const trimmed = newKeyword.trim();
    if (project.keywords.includes(trimmed)) {
      toast.error("Keyword already exists");
      return;
    }
    const updatedKeywords = [...project.keywords, trimmed];
    const save = updateProject({ ...project, keywords: updatedKeywords });
    setNewKeyword("");
    setShowAddKeyword(false);
    if (await save) toast.success(`Keyword "${trimmed}" added`);
  };

  const addTag = async () => {
    if (!project || !newTag.trim()) return;
    const trimmed = newTag.trim();
    if ((project.tags || []).includes(trimmed)) {
      toast.error("Tag already exists");
      return;
    }
    const updatedTags = [...(project.tags || []), trimmed];
    const save = updateProject({ ...project, tags: updatedTags });
    setNewTag("");
    setShowAddTag(false);
    if (await save) toast.success(`Tag "${trimmed}" added`);
  };

  const removeTag = async (tag: string) => {
    if (!project) return;
    const updatedTags = (project.tags || []).filter((t) => t !== tag);
    const save = updateProject({ ...project, tags: updatedTags });
    if (await save) toast.success(`Tag "${tag}" removed`);
  };

  const removeKeyword = async (keyword: string) => {
    if (!project) return;
    const updatedKeywords = project.keywords.filter((k) => k !== keyword);
    const save = updateProject({ ...project, keywords: updatedKeywords });
    if (await save) toast.success(`Keyword "${keyword}" removed`);
  };

  /**
   * Save an edited copy of the job. Only fields the caller changed are applied,
   * on top of the newest version, and only columns that differ are written.
   * Resolves to false (after telling the user) when the save failed.
   */
  const updateProject = (updatedProject: Project): Promise<boolean> => {
    const before = latestProject.current;
    if (!project || !before) return Promise.resolve(false);

    const edits = Object.fromEntries(
      Object.entries(updatedProject).filter(
        ([key, value]) => value !== (project as any)[key],
      ),
    );
    const after = { ...before, ...edits } as Project;
    latestProject.current = after;
    setProject(after);

    const columns = changedEntries(jobColumns(before), jobColumns(after));
    const beforeMeta = jobMetadata(before);
    const afterMeta = jobMetadata(after);
    const metadataEdits = changedEntries(beforeMeta, afterMeta);
    const metadataRemovals = Object.keys(beforeMeta).filter((key) => !(key in afterMeta));

    const save = saveQueue.current.then(async () => {
      try {
        const patch: Record<string, unknown> = { ...columns };
        if (Object.keys(metadataEdits).length || metadataRemovals.length) {
          // Re-read metadata so keys written elsewhere (the phone app, another
          // tab) since this page loaded are kept.
          const fresh = await dataService.getProject(after.id);
          if (!fresh) throw new Error("This job no longer exists");
          const metadata: Record<string, unknown> = {
            ...((fresh as any).metadata || {}),
            ...metadataEdits,
          };
          metadataRemovals.forEach((key) => delete metadata[key]);
          patch.metadata = metadata;
        }
        if (Object.keys(patch).length) {
          await dataService.updateProject(after.id, patch as any);
        }
        return true;
      } catch (error) {
        console.error("Error updating job:", error);
        toast.error(
          `Couldn't save your change: ${error instanceof Error ? error.message : "Unknown error"}`,
        );
        // Show what is really stored rather than an edit that never landed.
        void loadProject();
        return false;
      }
    });
    saveQueue.current = save;
    return save;
  };

  const isPublicJob =
    project?.metadata?.is_public ?? project?.status === "completed";

  const shareProject = async () => {
    if (!project) return;
    if (!isPublicJob) {
      const saved = await updateProject({
        ...project,
        metadata: {
          ...(project.metadata || {}),
          is_public: true,
          // Shareable by link, but kept out of search until it is finished.
          ...(project.status === "completed" ? {} : { noindex: true }),
        },
      });
      if (!saved) return;
    }
    const publicUrl = `${window.location.origin}/public/job/${project.id}`;
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast.success("Public link copied. Anyone with the link can view this job.");
    } catch {
      toast.success(`This job is public at ${publicUrl}`);
    }
    addActivityLogEntry("project_shared", "Job link shared");
  };

  const makeJobPrivate = async () => {
    if (!project) return;
    const saved = await updateProject({
      ...project,
      metadata: { ...(project.metadata || {}), is_public: false },
    });
    if (saved) toast.success("This job is now private");
  };

  const handlePhotoEdit = (photo: any) => {
    const photoUrl = typeof photo === "string" ? photo : photo.url;
    const photoObj = (project?.photos || []).find(
      (p: any) => (typeof p === "string" ? p : p.url) === photoUrl,
    ) as TaggedPhoto | string | undefined;
    if (!photoObj || typeof photoObj === "string" || !photoObj._dbId) {
      toast.error("This photo has no database record and can't be edited");
      return;
    }
    setEditingPhoto(photoObj);
    setEditPhotoTags((photoObj.tags || []).join(", "));
    setEditPhotoDescription((photoObj as any).description || "");
  };

  const savePhotoEdit = async () => {
    if (!project || !editingPhoto?._dbId) return;
    const tags = editPhotoTags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    setIsSavingPhoto(true);
    try {
      const { data: row, error: readError } = await supabase
        .from("job_media")
        .select("metadata")
        .eq("id", editingPhoto._dbId)
        .single();
      if (readError) throw readError;
      const metadata = { ...((row?.metadata as Record<string, any>) || {}), tags };
      const { error } = await supabase
        .from("job_media")
        .update({
          description: editPhotoDescription.trim() || null,
          metadata,
          updated_at: new Date().toISOString(),
        })
        .eq("id", editingPhoto._dbId);
      if (error) throw error;
      setProject((prev) =>
        prev
          ? {
              ...prev,
              photos: (prev.photos as any[]).map((p: any) =>
                typeof p === "object" && p._dbId === editingPhoto._dbId
                  ? { ...p, tags, description: editPhotoDescription.trim() }
                  : p,
              ),
            }
          : prev,
      );
      setEditingPhoto(null);
      toast.success("Photo updated");
    } catch (error) {
      console.error("Error updating photo:", error);
      toast.error("Failed to update photo");
    } finally {
      setIsSavingPhoto(false);
    }
  };

  const handlePhotoDelete = async (photo: any) => {
    if (!project || !confirm("Are you sure you want to delete this photo?")) return;
    const photoUrl = typeof photo === "string" ? photo : photo.url;
    const target = (project.photos as TaggedPhoto[]).find((p) => p.url === photoUrl);
    if (!target?._dbId) {
      toast.error("This photo can't be deleted. Reload the page and try again.");
      return;
    }
    try {
      await dataService.deleteProjectPhoto(target._dbId);
    } catch (error) {
      console.error("Error deleting photo:", error);
      toast.error("Failed to delete photo");
      return;
    }
    const saved = await updateProject({
      ...project,
      photos: (project.photos as TaggedPhoto[]).filter((p) => p._dbId !== target._dbId),
      activityLog: [
        newActivityEntry("photo_deleted", "Photo deleted from job"),
        ...(project.activityLog || []),
      ],
    });
    if (selectedPhoto === photoUrl) setSelectedPhoto(null);
    if (saved) toast.success("Photo deleted");
  };

  const handlePhotoToggleFavorite = async (photo: any) => {
    if (!project) return;

    try {
      const photoUrl = typeof photo === "string" ? photo : photo.url;
      const photoObj = project.photos.find(
        (p: any) => (typeof p === "string" ? p : p.url) === photoUrl,
      ) as any;
      const currentIsPrimary = typeof photoObj === "object" ? !!photoObj.isPrimary : false;
      const dbId = typeof photoObj === "object" ? photoObj._dbId : null;

      if (currentIsPrimary) {
        // Unstar: just clear this one
        if (dbId) await dataService.clearFeaturedMedia(dbId);
        const updatedPhotos = project.photos.map((p: any) =>
          (typeof p === "string" ? p : p.url) === photoUrl
            ? { ...p, isPrimary: false }
            : p
        );
        // Build the complete updated project in one shot to avoid stale-closure overwrites
        setProject({ ...project, photos: updatedPhotos });
        toast.success("Removed as primary photo");
      } else {
        // Star: set this as the only primary, clear all others
        if (dbId) await dataService.setFeaturedMedia(project.id, dbId);
        const updatedPhotos = project.photos.map((p: any) => {
          const url = typeof p === "string" ? p : p.url;
          return typeof p === "object"
            ? { ...p, isPrimary: url === photoUrl }
            : p;
        });
        // Build the complete updated project in one shot to avoid stale-closure overwrites
        setProject({ ...project, photos: updatedPhotos });
        toast.success("Set as primary photo");
      }
    } catch (error) {
      console.error("Error toggling favorite:", error);
      toast.error("Failed to update primary photo");
    }
  };

  const handlePhotoDownload = (photo: any) => {
    const photoUrl = typeof photo === "string" ? photo : photo.url;
    const a = document.createElement("a");
    a.href = photoUrl;
    a.download = `${project?.name || "project"}-photo.jpg`;
    a.click();
  };

  const handlePhotoViewDetails = (photo: any) => {
    const photoUrl = typeof photo === "string" ? photo : photo.url;
    setSelectedPhoto(photoUrl);
  };

  const formatTimestamp = (timestamp: string) => {
    return new Date(timestamp).toLocaleString();
  };

  const getFilteredUsers = () => {
    return staffUsers.filter((user) =>
      user.name.toLowerCase().includes(mentionQuery.toLowerCase()),
    );
  };

  if (isLoadingProject) {
    return (
      <AppLayout>
        <div className="container px-4 py-6 max-w-full overflow-x-hidden">
          <div className="flex items-center gap-4 mb-6">
            <Button aria-label="Go back" variant="ghost" size="icon" disabled>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <div className="h-8 w-48 bg-muted animate-pulse rounded" />
          </div>
          <div className="space-y-4">
            <div className="h-32 bg-muted animate-pulse rounded-lg" />
            <div className="h-64 bg-muted animate-pulse rounded-lg" />
          </div>
        </div>
      </AppLayout>
    );
  }

  if (!project && loadError) {
    return (
      <AppLayout>
        <div className="container px-4 py-6 max-w-full overflow-x-hidden">
          <div className="flex items-center gap-4 mb-6">
            <Link to="/admin/jobs">
              <Button aria-label="Go back" variant="ghost" size="icon">
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </Link>
            <h1 className="text-2xl font-bold">Couldn't load this job</h1>
          </div>
          <Card>
            <CardContent className="py-12 text-center">
              <p className="text-muted-foreground">
                The job couldn't be loaded. It has not been deleted — the app
                just couldn't reach it.
              </p>
              <p className="mt-2 text-sm text-muted-foreground">{loadError}</p>
              <div className="mt-4 flex items-center justify-center gap-2">
                <Button onClick={() => loadProject()}>Try again</Button>
                <Link to="/admin/jobs">
                  <Button variant="outline">Back to Jobs</Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </AppLayout>
    );
  }

  if (!project) {
    return (
      <AppLayout>
        <div className="container px-4 py-6 max-w-full overflow-x-hidden">
          <div className="flex items-center gap-4 mb-6">
            <Link to="/admin/jobs">
              <Button aria-label="Go back" variant="ghost" size="icon">
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </Link>
            <h1 className="text-2xl font-bold">Job Not Found</h1>
          </div>
          <Card>
            <CardContent className="py-12 text-center">
              <p className="text-muted-foreground">Job not found</p>
              <Link to="/admin/jobs">
                <Button className="mt-4">Back to Jobs</Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <React.Fragment key={`project-detail-fragment-${project.id}`}>
        <div
          className="w-full px-3 sm:px-4 py-6 max-w-full overflow-x-hidden min-w-0"
          key={`project-detail-${project.id}`}
        >
          <div key="project-detail-content">
            <div
              className="flex flex-col sm:flex-row sm:items-center gap-4 mb-6"
              key="header-nav"
            >
              <div className="flex items-center gap-4 flex-1">
                <Link to="/admin/jobs" key="back-link">
                  <Button aria-label="Go back" variant="ghost" size="icon">
                    <ArrowLeft className="h-5 w-5" />
                  </Button>
                </Link>
                <div className="flex-1 min-w-0" key="title-section">
                  {editingName ? (
                    <div className="flex items-center gap-2">
                      <input
                        autoFocus
                        type="text"
                        value={editNameValue}
                        onChange={(e) => setEditNameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            saveFieldEdit("name", editNameValue);
                            setEditingName(false);
                          }
                          if (e.key === "Escape") setEditingName(false);
                        }}
                        className="text-xl sm:text-2xl font-bold border-b-2 border-primary bg-transparent focus:outline-none w-full"
                      />
                      <Button size="sm" onClick={() => { saveFieldEdit("name", editNameValue); setEditingName(false); }}>Save</Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditingName(false)}>Cancel</Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 group/name">
                      <h1 className="text-xl sm:text-2xl font-bold truncate">
                        {project.name}
                      </h1>
                      <button
                        onClick={() => { setEditNameValue(project.name); setEditingName(true); }}
                        className="opacity-0 group-hover/name:opacity-100 transition-opacity text-muted-foreground hover:text-foreground"
                        title="Edit project name"
                      >
                        <Edit className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                  {/* Customer contact info */}
                  {editingContact ? (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <input
                        autoFocus
                        type="text"
                        placeholder="Customer name"
                        value={editContactName}
                        onChange={(e) => setEditContactName(e.target.value)}
                        className="border-b border-primary bg-transparent text-sm focus:outline-none w-32"
                      />
                      <input
                        type="tel"
                        placeholder="Phone"
                        value={editContactPhone}
                        onChange={(e) => setEditContactPhone(e.target.value)}
                        className="border-b border-primary bg-transparent text-sm focus:outline-none w-32"
                      />
                      <input
                        type="email"
                        placeholder="Email"
                        value={editContactEmail}
                        onChange={(e) => setEditContactEmail(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") saveContactEdit();
                          if (e.key === "Escape") setEditingContact(false);
                        }}
                        className="border-b border-primary bg-transparent text-sm focus:outline-none w-40"
                      />
                      <Button size="sm" className="h-6 text-xs px-2" onClick={saveContactEdit}>Save</Button>
                      <Button size="sm" variant="ghost" className="h-6 text-xs px-2" onClick={() => setEditingContact(false)}>Cancel</Button>
                    </div>
                  ) : (() => {
                      const cc = (project as any).client_contact || {};
                      const name = cc.name || cc.contact_name || "";
                      const phone = cc.phone || cc.contact_phone || "";
                      const email = cc.email || cc.contact_email || "";
                      const hasData = name || phone || email;
                      const openEdit = () => {
                        setEditContactName(name);
                        setEditContactPhone(phone);
                        setEditContactEmail(email);
                        setEditingContact(true);
                      };
                      return hasData ? (
                        <div className="flex flex-col gap-0.5 mt-1 group/contact">
                          {name && (
                            <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                              <User className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                              <span>{name}</span>
                            </div>
                          )}
                          {phone && (
                            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                              <Phone className="h-3 w-3 flex-shrink-0" />
                              <a href={`tel:${phone}`} className="hover:text-foreground transition-colors" onClick={(e) => e.stopPropagation()}>{phone}</a>
                            </div>
                          )}
                          {email && (
                            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                              <Mail className="h-3 w-3 flex-shrink-0" />
                              <a href={`mailto:${email}`} className="hover:text-foreground transition-colors" onClick={(e) => e.stopPropagation()}>{email}</a>
                            </div>
                          )}
                          <button
                            onClick={openEdit}
                            className="self-start mt-0.5 opacity-0 group-hover/contact:opacity-100 transition-opacity text-muted-foreground hover:text-foreground flex items-center gap-1 text-xs"
                          >
                            <Edit className="h-3 w-3" /> Edit
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={openEdit}
                          className="mt-1 text-sm text-muted-foreground/60 italic hover:text-muted-foreground transition-colors text-left"
                        >
                          + Add customer name, phone &amp; email
                        </button>
                      );
                    })()}
                  <div
                    className="flex items-center gap-2 text-muted-foreground mt-0.5"
                    key="address-display"
                  >
                    <MapPin className="h-4 w-4 flex-shrink-0" />
                    <span className="truncate text-sm">{project.address}</span>
                  </div>
                </div>
              </div>
              <div
                className="flex items-center gap-2 flex-shrink-0"
                key="action-buttons"
              >
                <DropdownMenu key="actions-dropdown">
                  <DropdownMenuTrigger asChild>
                    <Button className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5">
                      Actions
                      <ChevronDown className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem key="share-project" onClick={handleShare}>
                      <Share className="h-4 w-4 mr-2" />
                      Copy Public Link
                    </DropdownMenuItem>
                    {canWrite && isPublicJob && (
                      <DropdownMenuItem key="make-private" onClick={() => void makeJobPrivate()}>
                        <Lock className="h-4 w-4 mr-2" />
                        Make Private
                      </DropdownMenuItem>
                    )}
                    {canWrite && (
                      <DropdownMenuItem key="rename-project" onClick={() => { setEditNameValue(project.name); setEditingName(true); }}>
                        <Edit className="h-4 w-4 mr-2" />
                        Rename Project
                      </DropdownMenuItem>
                    )}
                    {canWrite && (
                      <DropdownMenuItem
                        key="delete-project"
                        onClick={handleDelete}
                        className="text-destructive focus:text-destructive"
                      >
                        <Trash2 className="h-4 w-4 mr-2" />
                        Delete Project
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            {/* Project Status and Completion */}
            <div key="project-status-wrapper">
              {project.status !== "completed" ? (
                <Card className="mb-6" key="project-status-active">
                  <CardContent className="p-4" key="status-active-content">
                    <div
                      className="flex items-center justify-between"
                      key="status-active-inner"
                    >
                      <div key="status-text">
                        <h3 className="font-medium">Project Status</h3>
                        <p className="text-sm text-muted-foreground">
                          <span key="start-date-text">
                            Started:{" "}
                            {formatJobDate(project.startDate || project.createdAt)}
                          </span>
                          {project.completionDate && (
                            <span key="expected-completion">
                              {" "}
                              • Expected:{" "}
                              {formatJobDate(project.completionDate)}
                            </span>
                          )}
                        </p>
                      </div>
                      <Button onClick={markProjectCompleted} className="gap-2">
                        <CheckCircle className="h-4 w-4" />
                        Mark Completed
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <Card
                  className="mb-6 border-green-200 bg-green-50"
                  key="project-status-completed"
                >
                  <CardContent className="p-4" key="status-completed-content">
                    <div
                      className="flex items-center gap-2"
                      key="status-completed-inner"
                    >
                      <CheckCircle className="h-5 w-5 text-green-600" />
                      <div key="completion-text">
                        <h3 className="font-medium text-green-800">
                          Project Completed
                        </h3>
                        <p className="text-sm text-green-700">
                          <span key="completion-date-text">
                            Completed on{" "}
                            {/* completed_at is the real jobs column (what the
                                mobile app and Mark Completed write);
                                completedDate is this page's legacy field. */}
                            {(project as any).completed_at || project.completedDate
                              ? new Date(
                                  (project as any).completed_at || project.completedDate,
                                ).toLocaleDateString()
                              : "Unknown"}
                          </span>
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}
            </div>

            {/* Tags row above tabs */}
            <div className="flex flex-wrap items-center gap-2 mb-3">
              {project.tags && project.tags.length > 0 && project.tags.map((tag, tagIndex) => (
                <Badge
                  key={`tag-${tagIndex}-${tag.replace(/\s+/g, "-")}`}
                  className="cursor-pointer bg-blue-100 text-blue-800 hover:bg-blue-200 border-0 gap-1"
                >
                  <span>{tag}</span>
                  <button
                    className="ml-0.5 hover:text-red-600 leading-none"
                    onClick={(e) => { e.stopPropagation(); removeTag(tag); }}
                  >
                    ×
                  </button>
                </Badge>
              ))}
              {showAddTag ? (
                <div className="flex items-center gap-1">
                  <input
                    autoFocus
                    type="text"
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") addTag();
                      if (e.key === "Escape") { setShowAddTag(false); setNewTag(""); }
                    }}
                    placeholder="New tag…"
                    className="text-sm border rounded px-2 py-0.5 w-32 focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  <button onClick={addTag} className="text-xs px-2 py-0.5 rounded bg-primary text-primary-foreground hover:bg-primary/90">Add</button>
                  <button onClick={() => { setShowAddTag(false); setNewTag(""); }} className="text-xs px-2 py-0.5 rounded hover:bg-muted">Cancel</button>
                </div>
              ) : (
                <Badge
                  variant="outline"
                  className="cursor-pointer hover:bg-muted"
                  onClick={() => setShowAddTag(true)}
                >
                  + Add Tag
                </Badge>
              )}
            </div>

            {/* Tabs */}
            <div className="border-b mb-6">
              <div className="flex space-x-1 overflow-x-auto scrollbar-hide pb-1">
                {[
                  { id: "overview", label: "Overview" },
                  { id: "tasks", label: "Tasks & Checklists" },
                  { id: "documents", label: "Documents" },
                  { id: "activity", label: "Activity Log" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors whitespace-nowrap flex-shrink-0 ${
                      activeTab === tab.id
                        ? "border-primary text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-3">
              {/* Main Content */}
              <div className="lg:col-span-2 space-y-6">
                {/* Overview Tab */}
                {activeTab === "overview" && (
                  <div className="space-y-6" key="overview-tab-content">
                    {/* Project Description */}
                    <Card>
                      <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle>Project Description</CardTitle>
                        {!editingDescription && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-foreground"
                            onClick={() => { setEditDescriptionValue(project.description || ""); setEditingDescription(true); }}
                            title="Edit description"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                        )}
                      </CardHeader>
                      <CardContent>
                        {editingDescription ? (
                          <div className="space-y-3">
                            <Textarea
                              autoFocus
                              value={editDescriptionValue}
                              onChange={(e) => setEditDescriptionValue(e.target.value)}
                              rows={4}
                              className="w-full"
                              placeholder="Project description…"
                            />

                            {/* Keywords in edit mode */}
                            <div className="pt-2 border-t">
                              <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1">
                                <Tag className="h-3 w-3" />
                                Keywords
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {project.keywords && project.keywords.length > 0 ? (
                                  project.keywords.map((keyword, index) => (
                                    <Badge
                                      key={`edit-keyword-${index}-${keyword.replace(/\s+/g, "-")}`}
                                      variant="secondary"
                                      className="cursor-pointer hover:bg-secondary/80"
                                    >
                                      <span>{keyword}</span>
                                      <button
                                        className="ml-1 hover:text-destructive"
                                        onClick={(e) => { e.stopPropagation(); removeKeyword(keyword); }}
                                      >
                                        ×
                                      </button>
                                    </Badge>
                                  ))
                                ) : (
                                  <span className="text-sm text-muted-foreground">No keywords added</span>
                                )}
                                {showAddKeyword ? (
                                  <div className="flex items-center gap-1">
                                    <input
                                      autoFocus
                                      type="text"
                                      value={newKeyword}
                                      onChange={(e) => setNewKeyword(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") addKeyword();
                                        if (e.key === "Escape") { setShowAddKeyword(false); setNewKeyword(""); }
                                      }}
                                      placeholder="New keyword…"
                                      className="text-sm border rounded px-2 py-0.5 w-32 focus:outline-none focus:ring-1 focus:ring-primary"
                                    />
                                    <button onClick={addKeyword} className="text-xs px-2 py-0.5 rounded bg-primary text-primary-foreground hover:bg-primary/90">Add</button>
                                    <button onClick={() => { setShowAddKeyword(false); setNewKeyword(""); }} className="text-xs px-2 py-0.5 rounded hover:bg-muted">Cancel</button>
                                  </div>
                                ) : (
                                  <Badge variant="outline" className="cursor-pointer hover:bg-muted" onClick={() => setShowAddKeyword(true)}>
                                    + Add Keyword
                                  </Badge>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 pt-1">
                              <Button
                                size="sm"
                                variant="outline"
                                className="gap-1.5 text-purple-600 border-purple-200 hover:bg-purple-50"
                                disabled={isRewritingDescription}
                                onClick={async () => {
                                  setIsRewritingDescription(true);
                                  try {
                                    const source = editDescriptionValue.trim() || project.name || "";
                                    if (!source) {
                                      toast.error("Write a description first");
                                      return;
                                    }
                                    const keywords = (project.keywords || []).join(", ");
                                    const { text } = await aiApi.rewrite(
                                      keywords ? `${source}\n\nKeywords to include: ${keywords}` : source,
                                      "professional",
                                    );
                                    if (text?.trim()) {
                                      setEditDescriptionValue(text.trim());
                                      toast.success("Description rewritten");
                                    }
                                  } catch (error) {
                                    toast.error(aiErrorMessage(error));
                                  } finally {
                                    setIsRewritingDescription(false);
                                  }
                                }}
                              >
                                <Sparkles className="h-3.5 w-3.5" />
                                {isRewritingDescription ? "Rewriting…" : "AI Rewrite"}
                              </Button>
                              <div className="flex gap-2 ml-auto">
                                <Button size="sm" onClick={() => { saveFieldEdit("description", editDescriptionValue); setEditingDescription(false); }}>Save</Button>
                                <Button size="sm" variant="ghost" onClick={() => setEditingDescription(false)}>Cancel</Button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <p className="text-muted-foreground">
                            {project.description || "No description provided"}
                          </p>
                        )}

                        {/* Keywords inside description card — only shown in view mode; edit mode shows them inline */}
                        {!editingDescription && (
                          <div className="mt-4 pt-4 border-t">
                            <p className="text-xs font-medium text-muted-foreground mb-2 flex items-center gap-1">
                              <Tag className="h-3 w-3" />
                              Keywords
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {project.keywords && project.keywords.length > 0 ? (
                                project.keywords.map((keyword, index) => (
                                  <Badge
                                    key={`keyword-${index}-${keyword.replace(/\s+/g, "-")}`}
                                    variant="secondary"
                                    className="cursor-pointer hover:bg-secondary/80"
                                  >
                                    <span>{keyword}</span>
                                    <button
                                      className="ml-1 hover:text-destructive"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        removeKeyword(keyword);
                                      }}
                                    >
                                      ×
                                    </button>
                                  </Badge>
                                ))
                              ) : (
                                <span className="text-sm text-muted-foreground">No keywords added</span>
                              )}
                              {showAddKeyword ? (
                                <div className="flex items-center gap-1">
                                  <input
                                    autoFocus
                                    type="text"
                                    value={newKeyword}
                                    onChange={(e) => setNewKeyword(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") addKeyword();
                                      if (e.key === "Escape") { setShowAddKeyword(false); setNewKeyword(""); }
                                    }}
                                    placeholder="New keyword…"
                                    className="text-sm border rounded px-2 py-0.5 w-32 focus:outline-none focus:ring-1 focus:ring-primary"
                                  />
                                  <button onClick={addKeyword} className="text-xs px-2 py-0.5 rounded bg-primary text-primary-foreground hover:bg-primary/90">Add</button>
                                  <button onClick={() => { setShowAddKeyword(false); setNewKeyword(""); }} className="text-xs px-2 py-0.5 rounded hover:bg-muted">Cancel</button>
                                </div>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="cursor-pointer hover:bg-muted"
                                  onClick={() => setShowAddKeyword(true)}
                                >
                                  + Add Keyword
                                </Badge>
                              )}
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader className="flex flex-row items-center justify-between">
                        <CardTitle className="flex items-center gap-2">
                          <Images className="h-5 w-5" />
                          Photos & Video ({project.photos.length})
                          {selectedPhotos.length > 0 && (
                            <Badge variant="secondary">
                              {selectedPhotos.length} selected
                            </Badge>
                          )}
                        </CardTitle>
                        <div className="flex items-center gap-2">
                          {selectedPhotos.length > 0 && (
                            <div className="flex gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={downloadSelectedPhotos}
                                className="gap-2"
                              >
                                <Download className="h-4 w-4" />
                                Download
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={shareProject}
                                className="gap-2"
                              >
                                <Share className="h-4 w-4" />
                                Share
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={selectAllPhotos}
                              >
                                {selectedPhotos.length === project.photos.length
                                  ? "Deselect All"
                                  : "Select All"}
                              </Button>
                            </div>
                          )}
                          {canWrite && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-2"
                              onClick={() => setShowMediaUploader(true)}
                            >
                              <Plus className="h-4 w-4" />
                              Add Media
                            </Button>
                          )}
                        </div>
                      </CardHeader>
                      <CardContent>
                        {project.photos.length > 0 ? (
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                            {project.photos.map((photo, index) => {
                              const photoUrl = getPhotoUrl(photo);
                              const photoTags = getPhotoTags(photo);
                              const isVideo = typeof photo === "object" && photo.media_type === "video";
                              return (
                                <div
                                  key={`photo-${index}-${photoUrl.slice(-10)}`}
                                  className={`group relative aspect-square cursor-pointer overflow-hidden rounded-lg bg-muted shadow-sm hover:shadow-lg transition-shadow ${
                                    selectedPhotos.includes(index)
                                      ? "ring-2 ring-primary"
                                      : ""
                                  }`}
                                  onClick={() => setSelectedPhoto(photoUrl)}
                                >
                                  {isVideo ? (
                                    <>
                                      <video
                                        src={photoUrl}
                                        className="h-full w-full object-cover transition-transform group-hover:scale-105"
                                        onClick={() => {
                                          setSelectedPhoto(photoUrl);
                                        }}
                                      />
                                      <div className="absolute inset-0 flex items-center justify-center bg-black/30 group-hover:bg-black/40 transition-colors pointer-events-none">
                                        <Video className="h-12 w-12 text-white" />
                                      </div>
                                    </>
                                  ) : (
                                    <>
                                      <ImageWithFallback
                                        // Tiles render the mobile-generated
                                        // 384px thumbnail when the row has
                                        // one, with the original as fallback;
                                        // the viewer always gets the original.
                                        photo={
                                          typeof photo === "object" && photo.thumbnailUrl
                                            ? {
                                                url: photo.thumbnailUrl,
                                                metadata: { fallbackUrls: [photo.url] },
                                              }
                                            : photo
                                        }
                                        alt={`Photo ${index + 1}`}
                                        className="h-full w-full object-cover transition-transform group-hover:scale-105"
                                        onClick={() => {
                                          setSelectedPhoto(photoUrl);
                                        }}
                                      />
                                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors pointer-events-none" />
                                    </>
                                  )}

                                  {/* Top-left controls: checkbox + star */}
                                  <div className="absolute top-2 left-2 flex items-center gap-1.5 z-10">
                                    <Checkbox
                                      checked={selectedPhotos.includes(index)}
                                      onCheckedChange={() =>
                                        togglePhotoSelection(index)
                                      }
                                      className="bg-white/80 border-white"
                                      onClick={(e) => e.stopPropagation()}
                                    />
                                    {(() => {
                                      const isPrimary = typeof photo === "object" ? !!photo.isPrimary : false;
                                      return (
                                        <button
                                          className={`rounded-full p-0.5 transition-all ${
                                            isPrimary
                                              ? "opacity-100 bg-black/40"
                                              : "opacity-0 group-hover:opacity-100 bg-black/40"
                                          }`}
                                          title={isPrimary ? "Primary photo – click to unset" : "Set as primary photo"}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handlePhotoToggleFavorite(photo);
                                          }}
                                        >
                                          <Star
                                            className={`h-4 w-4 transition-colors ${
                                              isPrimary
                                                ? "fill-yellow-400 text-yellow-400"
                                                : "text-white"
                                            }`}
                                          />
                                        </button>
                                      );
                                    })()}
                                  </div>

                                  {/* Primary badge label */}
                                  {typeof photo === "object" && photo.isPrimary && (
                                    <div className="absolute top-2 left-1/2 -translate-x-1/2">
                                      <span className="text-[10px] font-semibold bg-yellow-400 text-yellow-900 px-1.5 py-0.5 rounded-full leading-none whitespace-nowrap">
                                        Primary
                                      </span>
                                    </div>
                                  )}

                                  {photoTags.length > 0 && (
                                    <div className="absolute bottom-1 left-1 flex flex-wrap gap-1">
                                      {photoTags
                                        .slice(0, 2)
                                        .map((tag, tagIndex) => (
                                          <Badge
                                            key={`photo-${index}-tag-${tagIndex}-${tag.replace(/\s+/g, "-").toLowerCase()}`}
                                            variant="secondary"
                                            className="text-xs"
                                          >
                                            {tag}
                                          </Badge>
                                        ))}
                                      {photoTags.length > 2 && (
                                        <Badge
                                          key={`photo-${index}-more-tags`}
                                          variant="outline"
                                          className="text-xs"
                                        >
                                          +{photoTags.length - 2}
                                        </Badge>
                                      )}
                                    </div>
                                  )}
                                  <div className="absolute top-2 right-2 opacity-90 group-hover:opacity-100 transition-opacity">
                                    <PhotoActionMenu
                                      photo={photo}
                                      index={index}
                                      projectName={project.name}
                                      onEdit={handlePhotoEdit}
                                      onDelete={handlePhotoDelete}
                                      onToggleFavorite={
                                        handlePhotoToggleFavorite
                                      }
                                      onDownload={handlePhotoDownload}
                                      onViewDetails={handlePhotoViewDetails}
                                      isFavorite={
                                        typeof photo === "object"
                                          ? photo.isPrimary
                                          : false
                                      }
                                      className="h-6 w-6"
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="text-center py-12 text-muted-foreground">
                            <Images className="h-12 w-12 mx-auto mb-4 opacity-50" />
                            <p>No media uploaded yet</p>
                            <Button
                              variant="outline"
                              className="mt-4 gap-2"
                              onClick={() => fileInputRef.current?.click()}
                            >
                              <Plus className="h-4 w-4" />
                              Add First Media
                            </Button>
                          </div>
                        )}
                      </CardContent>
                    </Card>

                    {/* Google Map Section */}
                    <Card>
                      <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="flex items-center gap-2">
                          <MapPin className="h-5 w-5" />
                          Project Location
                        </CardTitle>
                        {!editingAddress && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-foreground"
                            onClick={() => { setEditAddressValue(project.address || ""); setEditingAddress(true); }}
                            title="Edit address"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                        )}
                      </CardHeader>
                      <CardContent>
                        <div className="space-y-4">
                          {editingAddress ? (
                            <div className="space-y-2">
                              <input
                                autoFocus
                                type="text"
                                value={editAddressValue}
                                onChange={(e) => setEditAddressValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") { saveFieldEdit("address", editAddressValue); setEditingAddress(false); }
                                  if (e.key === "Escape") setEditingAddress(false);
                                }}
                                placeholder="Enter address…"
                                className="w-full text-sm border rounded px-3 py-2 focus:outline-none focus:ring-1 focus:ring-primary"
                              />
                              <div className="flex gap-2">
                                <Button size="sm" onClick={() => { saveFieldEdit("address", editAddressValue); setEditingAddress(false); }}>Save</Button>
                                <Button size="sm" variant="ghost" onClick={() => setEditingAddress(false)}>Cancel</Button>
                              </div>
                            </div>
                          ) : (
                          <div className="flex items-center gap-2 text-sm text-muted-foreground">
                            <MapPin className="h-4 w-4" />
                            <a
                              href={`https://maps.google.com/?q=${encodeURIComponent(project.address)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary hover:underline"
                            >
                              {project.address}
                            </a>
                          </div>
                          )}
                          {project.gpsLat && project.gpsLng && (
                            <div className="text-sm text-muted-foreground">
                              <span key="gps-label" className="font-medium">
                                GPS:
                              </span>
                              <span key="gps-coordinates">
                                {" "}
                                {project.gpsLat}, {project.gpsLng}
                              </span>
                            </div>
                          )}
                          <SafeGoogleMapComponent
                            address={project.address}
                            lat={project.gpsLat ? Number(project.gpsLat) : undefined}
                            lng={project.gpsLng ? Number(project.gpsLng) : undefined}
                            height="256px"
                            zoom={15}
                            showControls={true}
                            showDirectionsButton={true}
                          />
                        </div>
                      </CardContent>
                    </Card>

                    {/* Street View Section */}
                    <StreetView
                      streetViewUrl={project.streetViewUrl}
                      hasStreetView={project.hasStreetView}
                      address={
                        project.address ||
                        `${project.streetAddress}, ${project.city}, ${project.state} ${project.zipCode}`
                      }
                      className="w-full"
                    />

                    {/* Notes Section */}
                    <Card>
                      <CardHeader className="flex flex-row items-center justify-between">
                        <CardTitle>Project Notes</CardTitle>
                        <Button
                          onClick={() => setShowAddNote(true)}
                          size="sm"
                          className="gap-2"
                        >
                          <Plus className="h-4 w-4" />
                          Add Note
                        </Button>
                      </CardHeader>
                      <CardContent>
                        {showAddNote && (
                          <div className="border rounded-lg p-4 mb-4 space-y-3">
                            <div className="relative">
                              <Textarea
                                placeholder="Add a note... Use @ to mention users"
                                value={newNote}
                                onChange={handleMentionInput}
                                rows={4}
                              />
                              {showMentionDropdown &&
                                getFilteredUsers().length > 0 && (
                                  <div className="absolute top-full left-0 right-0 bg-white border rounded-md shadow-lg z-10 max-h-40 overflow-y-auto">
                                    {getFilteredUsers().map((user) => (
                                      <div
                                        key={user.id}
                                        className="px-3 py-2 hover:bg-gray-100 cursor-pointer flex items-center gap-2"
                                        onClick={() => insertMention(user)}
                                      >
                                        <AtSign className="h-4 w-4" />
                                        <span>{user.name}</span>
                                        <span className="text-sm text-muted-foreground">
                                          {user.email}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                            </div>
                            <div className="flex gap-2">
                              <Button onClick={addNote} size="sm">
                                Add Note
                              </Button>
                              <Button
                                onClick={() => {
                                  setShowAddNote(false);
                                  setNewNote("");
                                  setShowMentionDropdown(false);
                                }}
                                variant="outline"
                                size="sm"
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        )}
                        <div className="space-y-4">
                          {project.notes &&
                          Array.isArray(project.notes) &&
                          project.notes.length > 0 ? (
                            project.notes.map((note, noteIdx) => (
                              <div
                                key={note.id || `note-${noteIdx}`}
                                className="border rounded-lg p-4"
                              >
                                <div className="flex items-start justify-between mb-2">
                                  <div className="flex items-center gap-2">
                                    <span className="font-medium text-sm">
                                      {note.createdBy}
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                      {formatTimestamp(note.createdAt)}
                                    </span>
                                    {note.updatedAt && (
                                      <span className="text-xs text-muted-foreground">
                                        (edited)
                                      </span>
                                    )}
                                  </div>
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <Button aria-label="More actions"
                                        variant="ghost"
                                        size="icon"
                                        className="h-6 w-6"
                                      >
                                        <MoreVertical className="h-3 w-3" />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                      <DropdownMenuItem
                                        onClick={() => setEditingNote(note.id)}
                                      >
                                        <Edit className="h-4 w-4 mr-2" />
                                        Edit
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onClick={() => deleteNote(note.id)}
                                        className="text-destructive focus:text-destructive"
                                      >
                                        <Trash2 className="h-4 w-4 mr-2" />
                                        Delete
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>
                                {editingNote === note.id ? (
                                  <div className="space-y-2">
                                    <Textarea
                                      defaultValue={note.content}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter" && e.ctrlKey) {
                                          editNote(
                                            note.id,
                                            e.currentTarget.value,
                                          );
                                        }
                                      }}
                                    />
                                    <div className="flex gap-2">
                                      <Button
                                        size="sm"
                                        onClick={(e) => {
                                          const textarea = e.currentTarget
                                            .parentElement
                                            ?.previousElementSibling as HTMLTextAreaElement;
                                          editNote(note.id, textarea.value);
                                        }}
                                      >
                                        Save
                                      </Button>
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setEditingNote(null)}
                                      >
                                        Cancel
                                      </Button>
                                    </div>
                                  </div>
                                ) : (
                                  <p className="text-sm whitespace-pre-wrap">
                                    {note.content}
                                  </p>
                                )}
                              </div>
                            ))
                          ) : (
                            <div className="text-center py-8 text-muted-foreground">
                              <MessageSquare className="h-8 w-8 mx-auto mb-2 opacity-50" />
                              <p>No notes added yet</p>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )}

                {/* Tasks & Checklists Tab */}
                {activeTab === "tasks" && (
                  <div className="space-y-6" key="tasks-tab-content">
                    <Card>
                      <CardHeader className="flex flex-row items-center justify-between">
                        <CardTitle>Tasks</CardTitle>
                        <Button
                          onClick={() => setShowAddTask(true)}
                          size="sm"
                          className="gap-2"
                        >
                          <Plus className="h-4 w-4" />
                          Add Task
                        </Button>
                      </CardHeader>
                      <CardContent>
                        {showAddTask && (
                          <div className="border rounded-lg p-4 mb-4 space-y-3">
                            <Input
                              placeholder="Task title"
                              value={newTask.title}
                              onChange={(e) =>
                                setNewTask((prev) => ({
                                  ...prev,
                                  title: e.target.value,
                                }))
                              }
                            />
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <Select
                                value={newTask.assignedTo}
                                onValueChange={(value) =>
                                  setNewTask((prev) => ({
                                    ...prev,
                                    assignedTo: value,
                                  }))
                                }
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="Assign to..." />
                                </SelectTrigger>
                                <SelectContent>
                                  {staffUsers.map((user) => (
                                    <SelectItem key={user.id} value={user.name}>
                                      {user.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Input
                                type="date"
                                placeholder="Due date"
                                value={newTask.dueDate}
                                onChange={(e) =>
                                  setNewTask((prev) => ({
                                    ...prev,
                                    dueDate: e.target.value,
                                  }))
                                }
                              />
                              <Input
                                type="time"
                                placeholder="Due time"
                                value={newTask.dueTime}
                                onChange={(e) =>
                                  setNewTask((prev) => ({
                                    ...prev,
                                    dueTime: e.target.value,
                                  }))
                                }
                              />
                            </div>
                            <div className="flex gap-2">
                              <Button onClick={addTask} size="sm">
                                Add Task
                              </Button>
                              <Button
                                onClick={() => setShowAddTask(false)}
                                variant="outline"
                                size="sm"
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        )}
                        <div className="space-y-3">
                          {project.tasks &&
                          Array.isArray(project.tasks) &&
                          project.tasks.length > 0 ? (
                            project.tasks.map((task, taskIdx) => (
                              <div
                                key={task.id || `task-${taskIdx}`}
                                className="flex items-start justify-between p-3 border rounded-lg"
                              >
                                <div className="flex items-start gap-3 flex-1">
                                  <input
                                    type="checkbox"
                                    checked={!!task.completed}
                                    onChange={() => toggleTask(task.id)}
                                    className="rounded mt-1"
                                  />
                                  <div className="flex-1">
                                    {editingTask === task.id ? (
                                      <div className="space-y-2">
                                        <Input
                                          defaultValue={task.title}
                                          placeholder="Task title"
                                        />
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                          <Select
                                            defaultValue={task.assignedTo}
                                          >
                                            <SelectTrigger>
                                              <SelectValue placeholder="Assign to..." />
                                            </SelectTrigger>
                                            <SelectContent>
                                              {staffUsers.map((user) => (
                                                <SelectItem
                                                  key={user.id}
                                                  value={user.name}
                                                >
                                                  {user.name}
                                                </SelectItem>
                                              ))}
                                            </SelectContent>
                                          </Select>
                                          <Input
                                            type="date"
                                            defaultValue={task.dueDate}
                                          />
                                          <Input
                                            type="time"
                                            defaultValue={task.dueTime}
                                          />
                                        </div>
                                        <div className="flex gap-2">
                                          <Button
                                            size="sm"
                                            onClick={(e) => {
                                              const container =
                                                e.currentTarget.closest(
                                                  ".space-y-2",
                                                );
                                              const titleInput =
                                                container?.querySelector(
                                                  'input[placeholder="Task title"]',
                                                ) as HTMLInputElement;
                                              const assignSelect =
                                                container?.querySelector(
                                                  "select",
                                                ) as HTMLSelectElement;
                                              const dateInput =
                                                container?.querySelector(
                                                  'input[type="date"]',
                                                ) as HTMLInputElement;
                                              const timeInput =
                                                container?.querySelector(
                                                  'input[type="time"]',
                                                ) as HTMLInputElement;

                                              editTask(task.id, {
                                                title:
                                                  titleInput?.value ||
                                                  task.title,
                                                assignedTo:
                                                  assignSelect?.value ||
                                                  task.assignedTo,
                                                dueDate:
                                                  dateInput?.value ||
                                                  task.dueDate,
                                                dueTime:
                                                  timeInput?.value ||
                                                  task.dueTime,
                                              });
                                            }}
                                          >
                                            Save
                                          </Button>
                                          <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() => setEditingTask(null)}
                                          >
                                            Cancel
                                          </Button>
                                        </div>
                                      </div>
                                    ) : (
                                      <div>
                                        <p
                                          className={`font-medium ${task.completed ? "line-through text-muted-foreground" : ""}`}
                                        >
                                          {task.title}
                                        </p>
                                        {task.assignedTo && (
                                          <p className="text-sm text-muted-foreground flex items-center gap-1">
                                            <UserPlus className="h-3 w-3" />
                                            {task.assignedTo}
                                          </p>
                                        )}
                                        {task.dueDate && (
                                          <p className="text-sm text-muted-foreground flex items-center gap-1">
                                            <Calendar className="h-3 w-3" />
                                            {new Date(
                                              task.dueDate,
                                            ).toLocaleDateString()}
                                            {task.dueTime &&
                                              ` at ${task.dueTime}`}
                                          </p>
                                        )}
                                        {task.completed && task.completedAt && (
                                          <p className="text-xs text-green-600 flex items-center gap-1">
                                            <CheckCircle className="h-3 w-3" />
                                            Completed by {
                                              task.completedBy
                                            } on{" "}
                                            {formatTimestamp(task.completedAt)}
                                          </p>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                                {editingTask !== task.id && (
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <Button aria-label="More actions"
                                        variant="ghost"
                                        size="icon"
                                        className="h-6 w-6"
                                      >
                                        <MoreVertical className="h-3 w-3" />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                      <DropdownMenuItem
                                        onClick={() => setEditingTask(task.id)}
                                      >
                                        <Edit className="h-4 w-4 mr-2" />
                                        Edit
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onClick={() => deleteTask(task.id)}
                                        className="text-destructive focus:text-destructive"
                                      >
                                        <Trash2 className="h-4 w-4 mr-2" />
                                        Delete
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                )}
                              </div>
                            ))
                          ) : (
                            <div className="text-center py-8 text-muted-foreground">
                              <User className="h-8 w-8 mx-auto mb-2 opacity-50" />
                              <p>No tasks assigned yet</p>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader className="flex flex-row items-center justify-between">
                        <CardTitle>Checklists</CardTitle>
                        <Button
                          onClick={() => setShowAddChecklist(true)}
                          size="sm"
                          className="gap-2"
                        >
                          <Plus className="h-4 w-4" />
                          Add Item
                        </Button>
                      </CardHeader>
                      <CardContent>
                        {showAddChecklist && (
                          <div className="border rounded-lg p-4 mb-4 space-y-3">
                            <Input
                              placeholder="Checklist item"
                              value={newChecklistItem}
                              onChange={(e) =>
                                setNewChecklistItem(e.target.value)
                              }
                            />
                            <div className="flex gap-2">
                              <Button onClick={addChecklistItem} size="sm">
                                Add Item
                              </Button>
                              <Button
                                onClick={() => setShowAddChecklist(false)}
                                variant="outline"
                                size="sm"
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        )}
                        <div className="space-y-3">
                          {project.checklist &&
                          Array.isArray(project.checklist) &&
                          project.checklist.length > 0 ? (
                            project.checklist.map((item, itemIdx) => (
                              <div
                                key={item.id || `checklist-${itemIdx}`}
                                className="flex items-start justify-between p-2 border rounded-lg"
                              >
                                <div className="flex items-start gap-3 flex-1">
                                  <input
                                    type="checkbox"
                                    checked={!!item.completed}
                                    onChange={() =>
                                      toggleChecklistItem(item.id)
                                    }
                                    className="rounded mt-1"
                                  />
                                  <div className="flex-1">
                                    {editingChecklistItem === item.id ? (
                                      <div className="space-y-2">
                                        <Input
                                          defaultValue={item.title}
                                          placeholder="Checklist item"
                                        />
                                        <div className="flex gap-2">
                                          <Button
                                            size="sm"
                                            onClick={(e) => {
                                              const input = e.currentTarget
                                                .parentElement
                                                ?.previousElementSibling as HTMLInputElement;
                                              editChecklistItem(
                                                item.id,
                                                input.value,
                                              );
                                            }}
                                          >
                                            Save
                                          </Button>
                                          <Button
                                            variant="outline"
                                            size="sm"
                                            onClick={() =>
                                              setEditingChecklistItem(null)
                                            }
                                          >
                                            Cancel
                                          </Button>
                                        </div>
                                      </div>
                                    ) : (
                                      <div>
                                        <span
                                          className={
                                            item.completed
                                              ? "line-through text-muted-foreground"
                                              : ""
                                          }
                                        >
                                          {item.title}
                                        </span>
                                        {item.completed && item.completedAt && (
                                          <p className="text-xs text-green-600 flex items-center gap-1 mt-1">
                                            <CheckCircle className="h-3 w-3" />
                                            Completed by {
                                              item.completedBy
                                            } on{" "}
                                            {formatTimestamp(item.completedAt)}
                                          </p>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                                {editingChecklistItem !== item.id && (
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <Button aria-label="More actions"
                                        variant="ghost"
                                        size="icon"
                                        className="h-6 w-6"
                                      >
                                        <MoreVertical className="h-3 w-3" />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                      <DropdownMenuItem
                                        onClick={() =>
                                          setEditingChecklistItem(item.id)
                                        }
                                      >
                                        <Edit className="h-4 w-4 mr-2" />
                                        Edit
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onClick={() =>
                                          deleteChecklistItem(item.id)
                                        }
                                        className="text-destructive focus:text-destructive"
                                      >
                                        <Trash2 className="h-4 w-4 mr-2" />
                                        Delete
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                )}
                              </div>
                            ))
                          ) : (
                            <div className="text-center py-8 text-muted-foreground">
                              <CheckCircle className="h-8 w-8 mx-auto mb-2 opacity-50" />
                              <p>No checklist items yet</p>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )}

                {/* Documents Tab */}
                {activeTab === "documents" && (
                  <Card key="documents-tab-content">
                    <CardHeader className="flex flex-row items-center justify-between">
                      <CardTitle className="flex items-center gap-2">
                        <FileText className="h-5 w-5" />
                        Project Documents
                      </CardTitle>
                      <Button
                        onClick={() => documentInputRef.current?.click()}
                        size="sm"
                        className="gap-2"
                      >
                        <Plus className="h-4 w-4" />
                        Upload Document
                      </Button>
                      <input
                        ref={documentInputRef}
                        type="file"
                        multiple
                        accept=".pdf,.doc,.docx,.txt,.jpg,.jpeg,.png,.zip,.xls,.xlsx"
                        className="hidden"
                        onChange={(e) => handleDocumentUpload(e.target.files)}
                      />
                    </CardHeader>
                    <CardContent>
                      {project.documents && project.documents.length > 0 ? (
                        <div className="space-y-3">
                          {project.documents.map((doc, docIdx) => (
                            <div
                              key={doc.id || `doc-${docIdx}`}
                              className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50"
                            >
                              <div className="flex items-center gap-3">
                                <FileText className="h-8 w-8 text-muted-foreground" />
                                <div>
                                  {renamingDocId === doc.id ? (
                                    <div className="flex items-center gap-1">
                                      <input
                                        autoFocus
                                        type="text"
                                        value={renameDocValue}
                                        onChange={(e) => setRenameDocValue(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") saveRenameDoc();
                                          if (e.key === "Escape") cancelRenameDoc();
                                        }}
                                        className="text-sm border rounded px-2 py-0.5 w-48 focus:outline-none focus:ring-1 focus:ring-primary"
                                      />
                                      <button
                                        onClick={saveRenameDoc}
                                        className="text-xs px-2 py-0.5 rounded bg-primary text-primary-foreground hover:bg-primary/90"
                                      >
                                        Save
                                      </button>
                                      <button
                                        onClick={cancelRenameDoc}
                                        className="text-xs px-2 py-0.5 rounded hover:bg-muted"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <p className="font-medium">{doc.name}</p>
                                  )}
                                  <div className="flex items-center gap-2 text-sm text-muted-foreground" style={{ display: renamingDocId === doc.id ? 'none' : undefined }}>
                                    <span>
                                      Uploaded on{" "}
                                      {new Date(
                                        doc.uploadedAt,
                                      ).toLocaleDateString()}
                                    </span>
                                    {doc.uploadedBy && <span>• by {doc.uploadedBy}</span>}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => window.open(doc.url, "_blank")}
                                >
                                  <ExternalLink className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    const a = document.createElement("a");
                                    a.href = doc.url;
                                    a.download = doc.name;
                                    document.body.appendChild(a);
                                    a.click();
                                    document.body.removeChild(a);
                                    toast.success("Document downloaded");
                                  }}
                                >
                                  <Download className="h-4 w-4" />
                                </Button>
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button aria-label="More actions" variant="ghost" size="sm">
                                      <MoreVertical className="h-4 w-4" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end">
                                    <DropdownMenuItem
                                      onClick={() => startRenameDoc(doc)}
                                    >
                                      <Edit className="h-4 w-4 mr-2" />
                                      Rename
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      onClick={() => deleteDocument(doc.id)}
                                      className="text-destructive focus:text-destructive"
                                    >
                                      <Trash2 className="h-4 w-4 mr-2" />
                                      Delete
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-center py-12 text-muted-foreground">
                          <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
                          <p>No documents uploaded yet</p>
                          <p className="text-sm mt-1">
                            Upload project documents, contracts, or files
                          </p>
                          <Button
                            variant="outline"
                            className="mt-4 gap-2"
                            onClick={() => documentInputRef.current?.click()}
                          >
                            <Plus className="h-4 w-4" />
                            Upload First Document
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Activity Log Tab */}
                {activeTab === "activity" && (
                  <Card key="activity-tab-content">
                    <CardHeader className="flex flex-row items-center justify-between">
                      <CardTitle>Activity Log</CardTitle>
                      <div className="flex items-center gap-2">
                        <Select defaultValue="10">
                          <SelectTrigger className="w-20">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="5">5</SelectItem>
                            <SelectItem value="10">10</SelectItem>
                            <SelectItem value="25">25</SelectItem>
                            <SelectItem value="50">50</SelectItem>
                            <SelectItem value="100">100</SelectItem>
                          </SelectContent>
                        </Select>
                        <span className="text-sm text-muted-foreground">
                          rows
                        </span>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {project.activityLog && project.activityLog.length > 0 ? (
                        <div className="space-y-4">
                          <div className="overflow-x-auto">
                            <table className="w-full">
                              <thead>
                                <tr className="border-b">
                                  <th className="text-left p-2 font-medium cursor-pointer hover:bg-muted">
                                    Platform
                                  </th>
                                  <th className="text-left p-2 font-medium cursor-pointer hover:bg-muted">
                                    Action
                                  </th>
                                  <th className="text-left p-2 font-medium cursor-pointer hover:bg-muted">
                                    User
                                  </th>
                                  <th className="text-left p-2 font-medium cursor-pointer hover:bg-muted">
                                    Date/Time
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {project.activityLog
                                  .slice(activityPage * 10, activityPage * 10 + 10)
                                  .map((entry, entryIdx) => (
                                    <tr
                                      key={entry.id || `entry-${entryIdx}`}
                                      className="border-b hover:bg-muted/50"
                                    >
                                      <td className="p-2">
                                        <div className="flex items-center gap-2">
                                          <span>
                                            {entry.platform === "mobile" ? (
                                              <Smartphone className="h-4 w-4 text-muted-foreground" />
                                            ) : (
                                              <Monitor className="h-4 w-4 text-muted-foreground" />
                                            )}
                                          </span>
                                          <Badge
                                            variant="outline"
                                            className="text-xs capitalize"
                                          >
                                            {entry.platform}
                                          </Badge>
                                        </div>
                                      </td>
                                      <td className="p-2">
                                        <span className="font-medium text-sm">
                                          {entry.description}
                                        </span>
                                      </td>
                                      <td className="p-2">
                                        <span className="text-sm text-muted-foreground">
                                          {entry.userName}
                                        </span>
                                      </td>
                                      <td className="p-2">
                                        <span className="text-sm text-muted-foreground">
                                          {formatTimestamp(entry.timestamp)}
                                        </span>
                                      </td>
                                    </tr>
                                  ))}
                              </tbody>
                            </table>
                          </div>

                          {project.activityLog.length > 10 && (
                            <div className="flex items-center justify-between text-sm text-muted-foreground">
                              <span>
                                <span key="pagination-text">
                                  Showing {activityPage * 10 + 1}-
                                  {Math.min((activityPage + 1) * 10, project.activityLog.length)} of{" "}
                                  {project.activityLog.length} entries
                                </span>
                              </span>
                              <div className="flex gap-2">
                                <Button
                                  key="pagination-prev"
                                  variant="outline"
                                  size="sm"
                                  disabled={activityPage === 0}
                                  onClick={() => setActivityPage((p) => Math.max(0, p - 1))}
                                >
                                  Previous
                                </Button>
                                <Button
                                  key="pagination-next"
                                  variant="outline"
                                  size="sm"
                                  disabled={(activityPage + 1) * 10 >= project.activityLog.length}
                                  onClick={() => setActivityPage((p) => p + 1)}
                                >
                                  Next
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="text-center py-8 text-muted-foreground">
                          <MessageSquare className="h-8 w-8 mx-auto mb-2 opacity-50" />
                          <p>No activity logged yet</p>
                          <p className="text-sm mt-1">
                            Activity will appear here as you work on the project
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}
              </div>

              {/* Sidebar */}
              <div className="space-y-6" key="sidebar-content">
                <Card>
                  <CardHeader>
                    <CardTitle>Project Information</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div>
                      <h4 className="font-medium mb-2 flex items-center gap-2">
                        <CalendarDays className="h-4 w-4" />
                        Created
                      </h4>
                      <p className="text-sm text-muted-foreground">
                        {formatJobDate(project.createdAt)}
                      </p>
                    </div>

                    <Separator />

                    {(project.customerName ||
                      project.mobilePhone ||
                      project.customerPhone ||
                      (project.additionalPhones &&
                        project.additionalPhones.length > 0)) && (
                      <div>
                        <Separator />
                        <div>
                          <h4 className="font-medium mb-2 flex items-center gap-2">
                            <Phone className="h-4 w-4" />
                            Customer Information
                          </h4>

                          {project.customerName && (
                            <div className="mb-2">
                              <p className="text-xs text-muted-foreground">
                                Name
                              </p>
                              <p className="text-sm font-medium">
                                {project.customerName}
                              </p>
                            </div>
                          )}

                          {(project.mobilePhone || project.customerPhone) && (
                            <div className="mb-2">
                              <p className="text-xs text-muted-foreground">
                                Mobile Phone
                              </p>
                              <a
                                href={`tel:${project.mobilePhone || project.customerPhone}`}
                                className="text-sm text-primary hover:underline"
                              >
                                {project.mobilePhone || project.customerPhone}
                              </a>
                            </div>
                          )}

                          {project.additionalPhones &&
                            project.additionalPhones.filter((phone) =>
                              phone.trim(),
                            ).length > 0 && (
                              <div className="mb-3">
                                <p className="text-xs text-muted-foreground">
                                  Additional Numbers
                                </p>
                                {project.additionalPhones
                                  .filter((phone) => phone.trim())
                                  .map((phone, index) => (
                                    <a
                                      key={`additional-phone-${index}-${phone.replace(/\D/g, "")}`}
                                      href={`tel:${phone}`}
                                      className="text-sm text-primary hover:underline block"
                                    >
                                      {phone}
                                    </a>
                                  ))}
                              </div>
                            )}

                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-2 w-full"
                            onClick={requestGoogleReview}
                            disabled={
                              !project.mobilePhone && !project.customerPhone
                            }
                          >
                            <Star className="h-4 w-4" />
                            Request Google Review
                          </Button>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Statistics</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground flex items-center gap-1">
                        <Images className="h-3 w-3" />
                        Photos
                      </span>
                      <span className="font-medium">
                        {project.photos.length}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground flex items-center gap-1">
                        <Video className="h-3 w-3" />
                        Videos
                      </span>
                      <span className="font-medium">
                        {project.videos?.length || 0}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground flex items-center gap-1">
                        <FileText className="h-3 w-3" />
                        Documents
                      </span>
                      <span className="font-medium">
                        {project.documents?.length || 0}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground flex items-center gap-1">
                        <MessageSquare className="h-3 w-3" />
                        Notes
                      </span>
                      <span className="font-medium">
                        {project.notes?.length || 0}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground flex items-center gap-1">
                        <User className="h-3 w-3" />
                        Tasks
                      </span>
                      <span className="font-medium">
                        {project.tasks?.length || 0}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground flex items-center gap-1">
                        <CheckCircle className="h-3 w-3" />
                        Checklist Items
                      </span>
                      <span className="font-medium">
                        {project.checklist?.length || 0}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground flex items-center gap-1">
                        <HardDrive className="h-3 w-3" />
                        Media Storage
                      </span>
                      <span className="font-medium">
                        {(() => {
                          // Calculate total media storage size from actual file sizes
                          let totalBytes = 0;
                          if (project.photos && Array.isArray(project.photos)) {
                            project.photos.forEach((photo: any) => {
                              // Handle both string URLs and object formats
                              if (typeof photo === "object" && photo.file_size) {
                                totalBytes += photo.file_size;
                              }
                            });
                          }
                          const totalMB = totalBytes / (1024 * 1024);
                          return totalMB.toFixed(2);
                        })()}{" "}
                        MB
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground">
                        Keywords
                      </span>
                      <span className="font-medium">
                        {project.keywords.length}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground">
                        Project Age
                      </span>
                      <span className="font-medium">
                        {Math.ceil(
                          (Date.now() - new Date(project.createdAt).getTime()) /
                            (1000 * 60 * 60 * 24),
                        )}{" "}
                        days
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          </div>
        </div>

        {/* Media Modal */}
        {selectedPhoto && (
          <div
            key="media-modal"
            className="fixed inset-0 bg-black/90 flex items-center justify-center z-[200]"
            onClick={() => setSelectedPhoto(null)}
          >
            <Button
              variant="ghost"
              size="icon"
              className="absolute top-4 right-4 z-10 text-white hover:bg-white/20"
              onClick={() => setSelectedPhoto(null)}
            >
              ×
            </Button>
            <div
              className="relative w-full h-full flex items-center justify-center p-10"
              onClick={(e) => e.stopPropagation()}
            >
              {(() => {
                const selectedMediaObj = project?.photos.find(
                  (p) => getPhotoUrl(p) === selectedPhoto
                );
                const isVideo =
                  typeof selectedMediaObj === "object" &&
                  selectedMediaObj?.media_type === "video";

                return isVideo ? (
                  <video
                    src={selectedPhoto}
                    controls
                    autoPlay
                    className="max-w-full max-h-full object-contain rounded-lg"
                    style={{ maxHeight: "calc(100vh - 80px)" }}
                  />
                ) : (
                  <img
                    src={selectedPhoto}
                    alt="Full size photo"
                    className="max-w-full max-h-full object-contain rounded-lg"
                    style={{ maxHeight: "calc(100vh - 80px)" }}
                  />
                );
              })()}
            </div>
          </div>
        )}

        {/* Project ID Display - Bottom Right */}
        <div className="fixed bottom-4 right-4 z-40">
          <div className="bg-muted/90 backdrop-blur-sm border rounded-lg px-3 py-2 shadow-lg">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>Project ID:</span>
              <code className="font-mono text-foreground font-medium">
                {project?.id}
              </code>
            </div>
          </div>
        </div>

        <Dialog open={!!editingPhoto} onOpenChange={(open) => !open && setEditingPhoto(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Edit Photo</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              {editingPhoto && (
                <img
                  src={editingPhoto.thumbnailUrl || editingPhoto.url}
                  alt=""
                  className="w-full max-h-48 object-contain rounded bg-muted"
                />
              )}
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Tags (comma separated)</label>
                <Input
                  value={editPhotoTags}
                  onChange={(e) => setEditPhotoTags(e.target.value)}
                  placeholder="before, kitchen, demo"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Description</label>
                <Textarea
                  value={editPhotoDescription}
                  onChange={(e) => setEditPhotoDescription(e.target.value)}
                  rows={3}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setEditingPhoto(null)}>Cancel</Button>
              <Button onClick={savePhotoEdit} disabled={isSavingPhoto}>
                {isSavingPhoto ? "Saving…" : "Save"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Review Request Dialog */}
        <ReviewRequest
          key="review-request-dialog"
          isOpen={showReviewRequest}
          onClose={() => setShowReviewRequest(false)}
          customerName={project?.customerName}
          customerEmail={project?.customerEmail}
          customerPhone={project?.mobilePhone || project?.customerPhone}
          projectName={project?.name || ""}
          onSend={handleSendReviewRequest}
        />

        {/* Smart Media Uploader */}
        {showMediaUploader && (
          <div
            key="media-uploader-modal"
            className="fixed inset-0 bg-black/50 flex items-center justify-center z-[200]"
          >
            <div className="bg-background rounded-lg p-6 max-w-4xl w-full mx-4 max-h-[90vh] overflow-y-auto">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-semibold">Add Photos & Videos</h3>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowMediaUploader(false)}
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <SmartMediaUploader
                onFilesReady={handleMediaFilesReady}
                projectInfo={{
                  name: project?.name || "",
                  keywords: project?.keywords || [],
                  address: project?.address,
                  customerName: project?.customerName,
                }}
                maxFiles={20}
                maxFileSize={50}
              />
            </div>
          </div>
        )}
      </React.Fragment>
    </AppLayout>
  );
}
