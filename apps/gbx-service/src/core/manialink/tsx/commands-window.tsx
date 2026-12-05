import { slot } from "maniatsx/theme";
import type { CommandsWindowData } from "../../chat/commands-windows";
import type { ManialinkPageProps } from "./types";
import { Label, Panel } from "./ui";
import { Window } from "./window";

// Inner area of the 140 x 81 window, after 2 units of padding
const WIDTH = 136;
const TABS_H = 5;
const HEAD_Y = -6.2;
const HEAD_H = 4;
const ROWS_Y = HEAD_Y - HEAD_H;
const ROW_H = 4.4;
const FOOTER_Y = -73.4;
const BUTTON_H = 3.6;

function Button(props: {
  pos: [number, number];
  width: number;
  label: string;
  action?: string;
  disabled?: boolean;
}) {
  const dim = props.disabled ? 0.3 : undefined;
  return (
    <frame pos={props.pos} size={[props.width, BUTTON_H]}>
      <Panel
        tone="surface"
        size={[props.width, BUTTON_H]}
        opacity={dim}
        action={props.disabled ? undefined : props.action}
      />
      <Label
        tone="text"
        font="title"
        pos={[props.width / 2, -BUTTON_H / 2]}
        size={[props.width - 1, BUTTON_H]}
        text={props.label}
        halign="center"
        valign="center2"
        textsize={0.8}
        opacity={dim}
      />
    </frame>
  );
}

const COLUMNS = [
  { x: 1, width: 38, title: "Command" },
  { x: 41, width: 68, title: "Description" },
  { x: 111, width: 24, title: "Source" },
];

function DefaultCommandsWindow(props: ManialinkPageProps) {
  const data = props.data as CommandsWindowData;
  const { pager } = data;
  const tabWidth = WIDTH / data.tabs.length;
  return (
    <Window id={props.id} title={props.title} size={[140, 81]}>
      <frame pos={[2, -2]} size={[WIDTH, 77]}>
        {data.tabs.map((tab, index) => {
          const active = tab.filter === data.filter;
          return (
            <frame pos={[index * tabWidth, 0]} size={[tabWidth, TABS_H]}>
              <Panel
                tone={active ? "surface" : "contentAlt"}
                size={[tabWidth, TABS_H]}
                action={active ? undefined : tab.action}
              />
              <Label
                tone={active ? "text" : "contentText"}
                font="title"
                pos={[tabWidth / 2, -TABS_H / 2]}
                size={[tabWidth - 2, TABS_H]}
                text={tab.title}
                halign="center"
                valign="center2"
                textsize={1}
              />
            </frame>
          );
        })}
        <frame pos={[0, HEAD_Y]} size={[WIDTH, HEAD_H]}>
          <Panel tone="surface" size={[WIDTH, HEAD_H]} />
          {COLUMNS.map((column) => (
            <Label
              tone="text"
              font="title"
              pos={[column.x, -HEAD_H / 2]}
              size={[column.width, HEAD_H]}
              text={column.title}
              valign="center2"
              textsize={0.8}
            />
          ))}
        </frame>
        {data.rows.length === 0 ? (
          <Label
            tone="contentTextMuted"
            font="body"
            pos={[WIDTH / 2, ROWS_Y - 8]}
            size={[WIDTH, 5]}
            text="No commands in this tab"
            halign="center"
            valign="center2"
            textsize={1}
          />
        ) : null}
        {data.rows.map((row, index) => (
          <frame pos={[0, ROWS_Y - index * ROW_H]} size={[WIDTH, ROW_H]}>
            {index % 2 === 1 ? (
              <Panel tone="contentAlt" size={[WIDTH, ROW_H]} opacity={0.6} />
            ) : null}
            <Label
              tone="contentText"
              font="title"
              pos={[COLUMNS[0].x, -ROW_H / 2]}
              size={[COLUMNS[0].width, ROW_H]}
              text={row.usage}
              valign="center2"
              textsize={0.85}
            />
            <Label
              tone="contentTextMuted"
              font="body"
              pos={[COLUMNS[1].x, -ROW_H / 2]}
              size={[COLUMNS[1].width, ROW_H]}
              text={row.description}
              valign="center2"
              textsize={0.85}
            />
            {/* Staff sources get the accent tint to set them apart */}
            <Label
              tone={row.staff ? "accent" : "contentTextMuted"}
              font="title"
              pos={[COLUMNS[2].x, -ROW_H / 2]}
              size={[COLUMNS[2].width, ROW_H]}
              text={row.source}
              valign="center2"
              textsize={0.85}
            />
          </frame>
        ))}
        <frame pos={[0, FOOTER_Y]} size={[WIDTH, BUTTON_H]}>
          <Label
            tone="contentText"
            font="body"
            pos={[103, -BUTTON_H / 2]}
            size={[24, BUTTON_H]}
            text={`${pager.from}-${pager.to} of ${pager.total}`}
            halign="right"
            valign="center2"
            textsize={0.8}
          />
          <Button
            pos={[104.5, 0]}
            width={11}
            label="‹ Prev"
            action={data.actions.prev}
            disabled={!pager.hasPrev}
          />
          <Label
            tone="contentText"
            font="body"
            pos={[120, -BUTTON_H / 2]}
            size={[7, BUTTON_H]}
            text={`${pager.page}/${pager.pages}`}
            halign="center"
            valign="center2"
            textsize={0.8}
          />
          <Button
            pos={[124.5, 0]}
            width={11.5}
            label="Next ›"
            action={data.actions.next}
            disabled={!pager.hasNext}
          />
        </frame>
      </frame>
    </Window>
  );
}

export const CommandsWindowPage = slot<ManialinkPageProps>(
  "commands/window",
  DefaultCommandsWindow,
);
