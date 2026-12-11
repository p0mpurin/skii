"use client";
import { useState } from "react";
import { Check } from "lucide-react";
import { useUi } from "@/components/app-language";
import {
  ageGroups,
  disciplines,
  levels,
  qualifications,
  spokenLanguageNames,
  spokenLanguages,
} from "@/lib/model";
import type { PilotData, TeachingProfile } from "@/lib/pilot-model";
import { Button, ErrorText, cn } from "./ui";

type ListKey = Exclude<keyof TeachingProfile, "specializations">;

/** Lets an instructor say what they teach, which auto-assign then follows. */
export function TeachingProfileForm({
  profile,
  choices,
  onSaved,
}: {
  profile: TeachingProfile;
  choices: PilotData["choices"];
  onSaved: (profile: TeachingProfile) => void;
}) {
  const { tr } = useUi();
  const [draft, setDraft] = useState(profile);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const changed = JSON.stringify(draft) !== JSON.stringify(profile);
  const required: ListKey[] = [
    "disciplines",
    "lessonTypes",
    "ageGroups",
    "levels",
    "languages",
    "locations",
  ];
  const missing = required.some((key) => !draft[key].length);

  function toggle(key: ListKey, value: string) {
    setSaved("");
    setDraft((current) => {
      const list = current[key] as string[];
      return {
        ...current,
        [key]: list.includes(value)
          ? list.filter((item) => item !== value)
          : [...list, value],
      };
    });
  }
  function group(
    key: ListKey,
    title: string,
    options: { value: string; label: string }[],
    hint?: string,
  ) {
    const selected = draft[key] as string[];
    return (
      <fieldset className="teach-group">
        <legend>
          {tr(title)}
          {required.includes(key) && !selected.length && (
            <span className="teach-missing">{tr("Choose at least one")}</span>
          )}
        </legend>
        {hint && <p>{tr(hint)}</p>}
        <div className="teach-chips">
          {options.map(({ value, label }) => {
            const on = selected.includes(value);
            return (
              <button
                type="button"
                key={value}
                className={cn("teach-chip", on && "on")}
                aria-pressed={on}
                onClick={() => toggle(key, value)}
              >
                {on && <Check size={14} aria-hidden />}
                {label}
              </button>
            );
          })}
        </div>
      </fieldset>
    );
  }
  const plain = (values: readonly string[]) =>
    values.map((value) => ({ value, label: tr(value) }));

  async function save() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/pilot", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(draft),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      onSaved(result.profile);
      setDraft(result.profile);
      setSaved(
        result.toCover
          ? tr(
              "Saved. The office will find another instructor for {count} of your lessons.",
              { count: result.toCover },
            )
          : tr("Saved. New lessons will match your profile."),
      );
    } catch (e) {
      setError(e instanceof Error ? tr(e.message) : tr("Could not save."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="teach-profile" aria-labelledby="teach-title">
      <h2 id="teach-title">{tr("What I teach")}</h2>
      <p className="teach-intro">
        {tr("The office uses this to give you lessons that suit you.")}
      </p>
      {group("disciplines", "Sports", plain(disciplines))}
      {group("lessonTypes", "Lesson types", [
        { value: "Private", label: tr("Private lessons") },
        { value: "Group", label: tr("Group courses") },
      ])}
      {group("ageGroups", "Ages", plain(ageGroups))}
      {group("levels", "Skill levels", plain(levels))}
      {group(
        "languages",
        "Languages",
        spokenLanguages.map((value) => ({
          value,
          label: tr(spokenLanguageNames[value]),
        })),
      )}
      {group(
        "qualifications",
        "Qualifications",
        plain(qualifications),
        "Some lessons need one of these.",
      )}
      {group(
        "locations",
        "Areas I work in",
        choices.locations.map(({ id, name }) => ({ value: id, label: name })),
      )}
      {group(
        "preferredLessonIds",
        "Lessons I prefer",
        choices.lessons
          .filter(({ group }) =>
            draft.lessonTypes.includes(group ? "Group" : "Private"),
          )
          .map(({ id, name }) => ({ value: id, label: tr(name) })),
        "You get these first when several instructors are free.",
      )}
      <label className="teach-group teach-notes">
        <span>{tr("Specializations")}</span>
        <input
          value={draft.specializations}
          maxLength={500}
          placeholder={tr("For example freestyle, race training")}
          onChange={(e) => {
            setSaved("");
            setDraft({ ...draft, specializations: e.target.value });
          }}
        />
      </label>
      <ErrorText error={error} />
      {saved && (
        <p className="teach-saved" role="status">
          <Check size={16} aria-hidden /> {saved}
        </p>
      )}
      {changed && (
        <div className="teach-actions">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              setDraft(profile);
              setError("");
            }}
          >
            {tr("Undo changes")}
          </Button>
          <Button disabled={busy || missing} onClick={() => void save()}>
            {tr("Save profile")}
          </Button>
        </div>
      )}
    </section>
  );
}
