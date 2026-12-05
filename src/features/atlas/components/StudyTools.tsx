import {
  BookOpen, Boxes, Compass, Dumbbell, Footprints, MapPin, PencilLine, Route,
  Sprout, Stethoscope, type LucideIcon,
} from 'lucide-react'

/**
 * StudyTools — the study-tool vocabulary shared by every surface that names
 * one: the tool id, its guard and its icon table.
 *
 * The study tools themselves now live on the OVERVIEW TAB (STUDY-TAB): the
 * guided tour, the SR study path, the circuit tracer, the dermatome chart,
 * the clinical case walk, the embryology timeline, the kinesiology lab, the
 * authoring desk and the structure reading card all run THERE, beside the
 * page's own live 3D body — the old floating sheet that squeezed itself
 * beside the atlas canvas is retired (the atlas keeps its full canvas back,
 * and every legacy ?study=… deep link redirects to the Overview tab).
 */

/** The study tools that can run on the Overview tab. */
export type StudyTool =
  | 'tour' | 'path' | 'circuit' | 'dermatome' | 'case'
  | 'embryo' | 'kinesio' | 'author' | 'read' | 'specimen'

/** Guard for a ?study= URL param (a legacy deep link, a hand-typed value). */
export function isStudyTool(v: string | null | undefined): v is StudyTool {
  return (
    v === 'tour' || v === 'path' || v === 'circuit' || v === 'dermatome' ||
    v === 'case' || v === 'embryo' || v === 'kinesio' || v === 'author' ||
    v === 'read' || v === 'specimen'
  )
}

/** One icon per tool — the Overview tool cards all read this table so a
 *  tool always wears the same mark everywhere it appears. */
export const STUDY_TOOL_ICONS: Record<StudyTool, LucideIcon> = {
  tour: Compass,
  path: Footprints,
  circuit: Route,
  dermatome: MapPin,
  case: Stethoscope,
  embryo: Sprout,
  kinesio: Dumbbell,
  author: PencilLine,
  read: BookOpen,
  specimen: Boxes,
}
