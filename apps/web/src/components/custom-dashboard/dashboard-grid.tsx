"use client";

import type { DashboardWidget } from "@/lib/custom-dashboards";
import {
  DASHBOARD_GRID_COLUMNS,
  DASHBOARD_ROW_HEIGHT,
} from "@/lib/custom-dashboards";
import { cn } from "@/lib/utils";
import { useCallback, useMemo, useRef, useState } from "react";
import ReactGridLayout, {
  useContainerWidth,
  verticalCompactor,
  type Layout,
} from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import { WIDGET_DRAG_CANCEL, WIDGET_DRAG_HANDLE } from "./widget-frame";
import { widgetRegistry } from "./widgets/registry";

const MARGIN: [number, number] = [12, 12];

export function DashboardGrid({
  widgets,
  editing,
  onChange,
  renderWidget,
}: {
  widgets: DashboardWidget[];
  editing: boolean;
  onChange: (widgets: DashboardWidget[]) => void;
  renderWidget: (widget: DashboardWidget) => React.ReactNode;
}) {
  const { width, containerRef, mounted } = useContainerWidth();
  // The grid moves items itself; the layout is committed to React state only when a gesture ends
  const interactingRef = useRef(false);
  const [interacting, setInteracting] = useState(false);

  const layout: Layout = useMemo(
    () =>
      widgets.map((w) => ({
        i: w.id,
        x: w.x,
        y: w.y,
        w: w.w,
        h: w.h,
        minW: widgetRegistry[w.type].minSize.w,
        minH: widgetRegistry[w.type].minSize.h,
      })),
    [widgets],
  );

  const commit = useCallback(
    (next: Layout) => {
      if (!editing) return;
      const byId = new Map(next.map((item) => [item.i, item]));
      let changed = false;
      const updated = widgets.map((w) => {
        const item = byId.get(w.id);
        if (!item) return w;
        if (
          item.x === w.x &&
          item.y === w.y &&
          item.w === w.w &&
          item.h === w.h
        )
          return w;
        changed = true;
        return { ...w, x: item.x, y: item.y, w: item.w, h: item.h };
      });
      if (changed) onChange(updated);
    },
    [editing, widgets, onChange],
  );

  const start = useCallback(() => {
    interactingRef.current = true;
    setInteracting(true);
  }, []);

  const stop = useCallback(
    (next: Layout) => {
      interactingRef.current = false;
      setInteracting(false);
      commit(next);
    },
    [commit],
  );

  // Ignore the per-frame layout updates fired during a drag or resize
  const handleLayoutChange = useCallback(
    (next: Layout) => {
      if (!interactingRef.current) commit(next);
    },
    [commit],
  );

  // Stable children: moving an item restyles its wrapper without re-rendering widget content
  const children = useMemo(
    () =>
      widgets.map((widget) => (
        <div key={widget.id}>{renderWidget(widget)}</div>
      )),
    [widgets, renderWidget],
  );

  return (
    <div
      ref={containerRef}
      className={cn(interacting && "dashboard-grid-interacting")}
    >
      {mounted && (
        <ReactGridLayout
          width={width}
          layout={layout}
          gridConfig={{
            cols: DASHBOARD_GRID_COLUMNS,
            rowHeight: DASHBOARD_ROW_HEIGHT,
            margin: MARGIN,
            containerPadding: [0, 0],
            maxRows: Infinity,
          }}
          dragConfig={{
            enabled: editing,
            bounded: false,
            handle: `.${WIDGET_DRAG_HANDLE}`,
            cancel: `.${WIDGET_DRAG_CANCEL}`,
            threshold: 3,
          }}
          resizeConfig={{ enabled: editing, handles: ["se"] }}
          compactor={verticalCompactor}
          onDragStart={start}
          onDragStop={stop}
          onResizeStart={start}
          onResizeStop={stop}
          onLayoutChange={handleLayoutChange}
        >
          {children}
        </ReactGridLayout>
      )}
    </div>
  );
}
