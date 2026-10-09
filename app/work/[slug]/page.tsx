import { publishedContent, contentHref } from "../../../lib/notes";
import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, ExternalLink, Github } from "lucide-react";
import Container from "../../../components/Container";
import Tag from "../../../components/Tag";
import DemoFrame from "../../../components/DemoFrame";
import ProjectFigure from "../../../components/ProjectFigure";
import WorkEditorialFigure from "../../../components/diagrams/WorkEditorialFigure";
import TrajectoryReplay from "../../../components/TrajectoryReplay";
import CopyBibtex from "../../../components/CopyBibtex";
import WorkChapters from "../../../components/WorkChapters";
import RecoveryPlayground from "../../../components/RecoveryPlayground";
import ProjectSystemAtlas from "../../../components/ProjectSystemAtlas";
import atlas from "../../../lib/project-atlas.json";
import OrnamentRule from "../../../components/decor/OrnamentRule";
import { getProjectBySlug, getAllProjectSlugs } from "../../../lib/projects";
import { site } from "../../../lib/site";
import { workTitleVtName } from "../../../lib/workTitle";

export function generateStaticParams() {
  return getAllProjectSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const project = getProjectBySlug(slug);
  if (!project) return { title: "Work" };
  return {
    title: project.cardTitle ?? project.title,
    description: project.shortDescription,
  };
}

export default async function WorkDetail({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const project = getProjectBySlug(slug);
  if (!project) notFound();
  const hasAtlas = atlas.some((item) => item.slug === project.slug);

  const architecture =
    project.diagrams?.filter(
      (item) => item.kind === "architecture" || item.kind === "editorial",
    ) ?? [];
  const pipelineFigures =
    project.trajectory || architecture.some((item) => item.kind === "editorial")
      ? []
      : (project.diagrams?.filter((item) => item.kind === "pipeline") ?? []);
  const evaluation = project.diagrams?.filter((item) => item.kind === "evaluation") ?? [];
  const arxivUrl = project.arxivId ? `https://arxiv.org/abs/${project.arxivId}` : undefined;
  const theater = project.trajectory?.kind === "coding-agent";
  const title = project.cardTitle ?? project.title;

  return (
    <article className="pt-28 md:pt-32 pb-20">
      {project.arxivId ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "ScholarlyArticle",
              name: project.title,
              author: { "@type": "Person", name: site.name },
              datePublished: "2026-05",
              identifier: `arXiv:${project.arxivId}`,
              url: arxivUrl,
              creativeWorkStatus: "UnderReview",
              description: project.shortDescription,
            }),
          }}
        />
      ) : null}
      <Container>
        <Link href="/work" className="button-ghost mb-8">
          <ArrowLeft size={14} /> Back to work
        </Link>
        <div className="grid items-end gap-10 lg:grid-cols-[minmax(0,1fr)_16.5rem]">
          <header>
            <p className="eyebrow">{project.venue ?? project.categoryTags.join(" · ")}</p>
            <div className="mt-5">
              <h1
                className="font-display text-hero font-light text-balance"
                style={{ viewTransitionName: workTitleVtName(project.slug) }}
              >
                {title}
              </h1>
            </div>
            {project.cardTitle ? (
              <p className="mt-5 max-w-3xl font-display text-2xl italic leading-snug text-[var(--sakura-ink-soft)]">
                {project.title}
              </p>
            ) : null}
            <p className="mt-6 max-w-2xl text-xl leading-[1.65] text-[var(--sakura-ink-soft)]">
              {project.shortDescription}
            </p>
            <OrnamentRule className="mt-8 max-w-sm" />
          </header>
          <aside>
            <div className="sakura-glass rounded-3xl p-6">
              {project.venue ? (
                <>
                  <p className="eyebrow">Venue</p>
                  <p className="font-display text-xl mt-3 leading-snug">{project.venue}</p>
                </>
              ) : (
                <p className="eyebrow">Technology</p>
              )}
              <div className="flex flex-wrap gap-2 mt-5">
                {project.techStack.map((item) => (
                  <Tag key={item} label={item} />
                ))}
              </div>
              <div className="mt-6 space-y-3">
                {arxivUrl ? (
                  <a className="button-primary w-full" href={arxivUrl} target="_blank" rel="noreferrer">
                    <ExternalLink size={14} /> arXiv:{project.arxivId}
                  </a>
                ) : null}
                {project.bibtex ? <CopyBibtex bibtex={project.bibtex} /> : null}
                {project.repoUrl ? (
                  <a
                    className="button-ghost w-full"
                    href={project.repoUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Github size={14} /> Repository
                  </a>
                ) : null}
                {project.demoUrl ? (
                  <a
                    className="button-primary w-full"
                    href={project.demoUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink size={14} /> Live demo
                  </a>
                ) : null}
              </div>
            </div>
          </aside>
        </div>
        <div className="my-12 grid sm:grid-cols-3 gap-px bg-[var(--sakura-line-soft)] border border-[var(--sakura-line-soft)] rounded-3xl overflow-hidden">
          <Meta
            label="Period / contribution"
            value={project.role || "Student project · contribution documented below"}
          />
          <Meta label="Type" value={project.categoryTags.join(" / ")} />
          <Meta label="Focus" value={project.llmWorkflow || project.shortDescription} />
        </div>
        <WorkChapters>
          <div className="space-y-16">
              {theater && project.trajectory ? (
                <Content title="Eval theater" chapter="01 Loop">
                  <RecoveryPlayground />
                </Content>
              ) : null}
              <Content
                title="Context & problem"
                chapter={theater ? "02 Context" : "01 Context"}
              >
                <p>{project.context || project.longDescription}</p>
                {project.context ? <p>{project.longDescription}</p> : null}
              </Content>
              {hasAtlas ? (
                <Content title="System approach" chapter="02 System">
                  {project.systemDesign ? <p>{project.systemDesign}</p> : null}
                  <ProjectSystemAtlas slug={project.slug} />
                </Content>
              ) : architecture.length || pipelineFigures.length || (!theater && project.trajectory) ? (
                <Content
                  title="System approach"
                  chapter={theater ? "03 System" : "02 System"}
                >
                  {project.systemDesign ? <p>{project.systemDesign}</p> : null}
                  <div className="space-y-8">
                    {architecture.map((diagram) =>
                      diagram.kind === "editorial" ? (
                        <WorkEditorialFigure key={diagram.caption} diagram={diagram} />
                      ) : (
                        <ProjectFigure key={diagram.caption} diagram={diagram} />
                      ),
                    )}
                    {!theater && project.trajectory ? (
                      <TrajectoryReplay trajectory={project.trajectory} />
                    ) : null}
                    {pipelineFigures.map((diagram) => (
                      <ProjectFigure key={diagram.caption} diagram={diagram} />
                    ))}
                  </div>
                </Content>
              ) : project.systemDesign ? (
                <Content
                  title="System approach"
                  chapter={theater ? "03 System" : "02 System"}
                >
                  <p>{project.systemDesign}</p>
                  {project.llmWorkflow ? (
                    <div className="sakura-glass rounded-3xl p-7 mt-8">
                      <p className="eyebrow">Workflow</p>
                      <p className="font-display text-2xl mt-3">{project.llmWorkflow}</p>
                    </div>
                  ) : null}
                </Content>
              ) : null}
              {project.slug === "coding-agent-policy-optimization" ? (
                <Content title="Kiki · CLI & Web console" chapter="Kiki Runtime">
                  <p>{project.userFlow}</p>
                  <p>{project.architecture}</p>
                  <ul className="space-y-4 list-disc pl-5">
                    {project.decisions?.map(item => <li key={item}>{item}</li>)}
                  </ul>
                </Content>
              ) : null}
              <Content
                title="Key implementation"
                chapter={theater ? "04 Build" : "03 Build"}
              >
                <ul className="space-y-4 list-disc pl-5">{project.highlights.map(item => <li key={item}>{item}</li>)}</ul>
              </Content>
              {evaluation.length || project.results ? (
                <Content
                  title="Evaluation & outcome"
                  chapter={theater ? "05 Evaluation" : "04 Evaluation"}
                  id="evaluation"
                >
                  {evaluation.map((diagram) => (
                    <ProjectFigure key={diagram.caption} diagram={diagram} />
                  ))}
                  {project.results ? (
                    <blockquote className="border-l-[3px] border-[var(--sakura-accent-deep)] pl-7 font-display text-3xl leading-tight">
                      {project.results}
                    </blockquote>
                  ) : null}
                </Content>
              ) : null}
              {project.demoUrl ? (
                <Content title="Live environment" chapter="05 Demo">
                  <DemoFrame url={project.demoUrl} title={project.title} />
                </Content>
              ) : null}
            </div>
          </WorkChapters>
          {publishedContent.some(note => note.linkedProject?.href === `/work/${project.slug}`) ? <section className="mt-16 border-t border-[var(--sakura-line-soft)] pt-8"><h2 className="text-2xl">相关博客与札记</h2><div className="mt-5 space-y-4">{publishedContent.filter(note => note.linkedProject?.href === `/work/${project.slug}`).map(note => <Link key={note.slug} className="block" href={contentHref(note)}>{note.titleZh || note.title} ↗</Link>)}</div></section> : null}
      </Container>
    </article>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-[var(--sakura-bg-deep)]/85 p-6">
      <span className="eyebrow">{label}</span>
      <p className="mt-3 text-sm leading-6">{value}</p>
    </div>
  );
}

function Content({
  title,
  chapter,
  id,
  children,
}: {
  title: string;
  chapter: string;
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <section data-chapter={chapter} id={id} className="scroll-mt-24">
      <header className="mb-5">
        <p className="eyebrow">{chapter}</p>
        <h2 className="mt-1.5 font-display text-[clamp(1.7rem,2.6vw,2.35rem)] font-light leading-tight">
          {title}
        </h2>
      </header>
      <div className="space-y-6 leading-[1.65] text-[var(--sakura-ink-soft)] [&>p]:max-w-2xl [&>ol]:max-w-3xl [&>blockquote]:max-w-3xl">
        {children}
      </div>
    </section>
  );
}
