import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { toast } from "@/lib/toast";
import { Dialog } from "@/components/Dialog";
import { Spinner } from "@/components/ui";
import { bazarr, SUBTITLE_FILE_EXTENSIONS, type ManualSubTarget } from "@/api/bazarr";
import { t } from "@/i18n/es";
import { errorMessage } from "@/lib/errors";

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

const validExtension = (name: string) => SUBTITLE_FILE_EXTENSIONS.some((ext) => name.toLowerCase().endsWith(ext));

/** Sube a Bazarr un archivo de subtítulos propio para una película o un episodio. */
export function UploadSubtitleDialog({ target, what, onClose }: { target: ManualSubTarget | null; what: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [lang, setLang] = useState("");
  const [forced, setForced] = useState(false);
  const [hi, setHi] = useState(false);
  const open = !!target;
  const langs = useQuery({
    queryKey: ["bazarr", "languages"],
    queryFn: bazarr.getLanguages,
    enabled: open,
    staleTime: 10 * 60_000,
    retry: false,
  });
  const enabled = useMemo(() => (langs.data ?? []).filter((l) => l.enabled), [langs.data]);
  const others = useMemo(() => (langs.data ?? []).filter((l) => !l.enabled), [langs.data]);
  // Cada apertura empieza limpia; el idioma por defecto es el primero que tengas activado en Bazarr.
  useEffect(() => {
    if (open) {
      setFile(null);
      setForced(false);
      setHi(false);
      setLang("");
    }
  }, [open]);
  useEffect(() => {
    if (open && !lang && langs.data?.length) setLang((enabled[0] ?? langs.data[0]).code2);
  }, [open, lang, langs.data, enabled]);

  const upload = useMutation({
    mutationFn: async () => {
      const part = { filename: file!.name, base64: await readBase64(file!) };
      await bazarr.uploadSubtitle(target!, { file: part, language: lang, forced, hi });
    },
    onSuccess: async () => {
      toast.success(t.subtitles.uploaded(lang));
      await qc.invalidateQueries({ queryKey: ["bazarr"] });
      onClose();
    },
    onError: (e) => toast.error(errorMessage(e, "bazarr")),
  });

  if (!target) return null;
  const badFormat = !!file && !validExtension(file.name);
  return (
    <Dialog open onOpenChange={(o) => !o && !upload.isPending && onClose()} title={t.subtitles.uploadTitle(what)}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (file && lang && !badFormat) upload.mutate();
        }}
      >
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">{t.subtitles.uploadFile}</span>
          <input
            type="file"
            className="input"
            accept={SUBTITLE_FILE_EXTENSIONS.join(",")}
            aria-label={t.subtitles.uploadFile}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <span className={badFormat ? "text-xs text-danger" : "text-xs text-muted"}>
            {badFormat ? t.subtitles.uploadBadFormat : t.subtitles.uploadFormats}
          </span>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">{t.subtitles.uploadLanguage}</span>
          {langs.isLoading ? (
            <Spinner />
          ) : (
            <select className="input" value={lang} onChange={(e) => setLang(e.target.value)} aria-label={t.subtitles.uploadLanguage}>
              {enabled.length > 0 && (
                <optgroup label={t.subtitles.uploadLanguagesEnabled}>
                  {enabled.map((l) => (
                    <option key={l.code2} value={l.code2}>
                      {l.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {others.length > 0 && (
                <optgroup label={t.subtitles.uploadLanguagesOther}>
                  {others.map((l) => (
                    <option key={l.code2} value={l.code2}>
                      {l.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          )}
          {langs.isError && <span className="text-xs text-danger">{errorMessage(langs.error, "bazarr")}</span>}
        </label>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" className="h-4 w-4" checked={forced} onChange={(e) => setForced(e.target.checked)} />
            {t.subtitles.uploadForced}
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" className="h-4 w-4" checked={hi} onChange={(e) => setHi(e.target.checked)} />
            {t.subtitles.uploadHi}
          </label>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" disabled={upload.isPending} onClick={onClose}>
            {t.common.cancel}
          </button>
          <button type="submit" className="btn-primary" disabled={!file || !lang || badFormat || upload.isPending}>
            {upload.isPending ? <Spinner className="h-4 w-4" /> : <Upload className="h-4 w-4" />} {t.subtitles.uploadSubmit}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
