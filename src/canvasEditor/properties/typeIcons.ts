import type { LucideIcon } from 'lucide-react';
import {
  CircleDot,
  Image,
  Minus,
  Rows3,
  Shapes,
  Sigma,
  Spline,
  Table,
  Type,
} from 'lucide-react';
import type { ObjectType } from '@canvasStore';

export const TYPE_ICONS: Record<ObjectType, LucideIcon> = {
  shape: Shapes,
  node: CircleDot,
  edge: Spline,
  line: Minus,
  formula: Sigma,
  image: Image,
  text: Type,
  'uml-class': Rows3,
  table: Table,
};
