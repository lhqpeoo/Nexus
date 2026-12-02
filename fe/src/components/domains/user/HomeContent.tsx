import { Icon } from "../../common/primitives";
import type { IconName } from "../../../types/presentation";
export interface HomeSection {
  title: string;
  icon: IconName;
  description: string;
}
export function HomeContent({
  title,
  description,
  metrics,
  sections,
}: {
  title: string;
  description: string;
  metrics: string[];
  sections: HomeSection[];
}) {
  return (
    <div data-ui="page-content live-home" className={"p-[28px] [@media(width<=540px)]:p-[18px] [&_h1]:text-[26px] [&_h1]:font-[700] [&_h1]:mb-[8px]"}>
      <div data-ui="page-heading" className={"flex justify-between items-end mb-[17px] gap-[24px] [&_h1]:m-[5px_0_3px] [&_h1]:text-[25px] [&_h1]:leading-[1.18] [&_h1]:tracking-[-.6px] [&_h1]:[color:#111d32] [&_p]:m-[0] [&_p]:[color:#71809d] [&_p]:text-[11px] [&_p]:max-w-[690px] [[data-ui~=support-shipment-page]>&]:items-center [[data-ui~=support-order-detail-page]>&]:items-center [[data-ui~=live-home]_&]:mb-[24px] [[data-ui~=live-home]_&_p]:[color:var(--color-muted)]"}>
        <div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
      </div>
      <div data-ui="metrics-grid" className={"grid [grid-template-columns:repeat(4,_1fr)] gap-[12px] mb-[12px] [@media(width<=540px)]:[[data-ui~=live-shell]_&]:[grid-template-columns:1fr] [@media(540px<width<=900px)]:[[data-ui~=live-shell]_&]:[grid-template-columns:repeat(2,minmax(0,1fr))]"}>
        {metrics.map((label) => (
          <section data-ui="metric-card" className={"relative [background:white] [border:1px_solid_#edf0f6] rounded-[10px] p-[14px_15px_12px] min-h-[131px] [box-shadow:var(--shadow-panel)] overflow-hidden [[data-ui~=live-home]_&_p]:[color:var(--color-muted)]"} key={label}>
            <div data-ui="metric-top" className={""}>
              <span>{label}</span>
              <Icon name="activity" />
            </div>
            <strong data-ui="live-metric-value" className={"text-[30px] block m-[16px_0]"}>—</strong>
            <p>Chưa có dữ liệu</p>
          </section>
        ))}
      </div>
      <div data-ui="two-col" className={"grid [grid-template-columns:1.5fr_1fr] gap-[12px] [@media(width<=900px)]:[[data-ui~=live-shell]_&]:[grid-template-columns:1fr]"}>
        {sections.map((section) => (
          <section data-ui="panel simple-panel" className={"[background:white] [border:1px_solid_#e9edf5] rounded-[10px] [box-shadow:var(--shadow-panel)] p-[14px] m-[16px]"} key={section.title}>
            <div data-ui="panel-heading" className={"flex justify-between items-start gap-[12px] mb-[12px] [&_h2]:text-[12px] [&_h2]:m-[0] [&_h2]:[color:#17233a] [&_h2]:flex [&_h2]:items-center [&_h2]:gap-[6px] [&_p]:m-[4px_0_0] [&_p]:text-[8px] [&_p]:[color:#8390a5] [[data-ui~=alerts-panel]_&_h2]:[color:#a52a34] [[data-ui~=support-order-info-card]>&]:mb-[5px]"}>
              <h2>{section.title}</h2>
              <Icon name={section.icon} />
            </div>
            <div data-ui="live-empty" className={"flex flex-col items-center justify-center gap-[14px] min-h-[230px] p-[28px] text-center [color:var(--color-muted)] [&_h3]:[color:var(--color-navy)] [&_h3]:font-[600]"}>
              <Icon name={section.icon} size={30} />
              <h3>Chưa có dữ liệu để hiển thị</h3>
              <p>{section.description}</p>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
