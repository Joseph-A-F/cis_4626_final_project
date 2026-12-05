/**
 * @file ResumePatchApplier.ts
 * @description Pure domain service for cloning resumes, configuring sections, inserting gaps, and applying AI diffs.
 *
 * Purpose:
 * Centralizes all immutable mutations on `ResumeDocument` so both manual user edits and
 * confirmed AI tool-call suggestions follow deterministic, testable state transitions.
 *
 * How it accomplishes this:
 * 1. Clones the Master Resume with bullet-level provenance IDs (`sourceMasterBulletId`).
 * 2. Exposes section configuration helpers (add custom section, rename, reorder, toggle visibility, delete).
 * 3. Applies confirmed `ResumeEditSuggestion` objects to the tailored resume and optionally syncs
 *    confirmed gap-fills or improvements back to the Master Resume.
 */

import {
  GapPlaceholder,
  ResumeBullet,
  ResumeContact,
  ResumeDocument,
  ResumeEditSuggestion,
  ResumeItem,
  ResumeSection,
  ResumeSectionCategory,
  ResumeSectionLayout,
} from '../../types/resume';

/**
 * Options used when creating a new user-configured or AI-suggested resume section.
 */
export interface AddSectionOptions {
  heading: string;
  category?: ResumeSectionCategory;
  layout?: ResumeSectionLayout;
  isCustom?: boolean;
  initialText?: string;
}

/**
 * Stateless domain service encapsulating immutable resume editing, section configuration, and diff application.
 */
export class ResumePatchApplier {
  private idCounter = 0;

  /**
   * Returns the current UTC timestamp formatted as an ISO-8601 string.
   */
  private nowIso(): string {
    const currentDate = new Date();
    return currentDate.toISOString();
  }

  /**
   * Generates a unique client-side identifier with a descriptive prefix.
   */
  public createId(prefix: string): string {
    this.idCounter += 1;
    const nowMs = Date.now();
    const timestamp = nowMs.toString(36);
    const randomNum = Math.random();
    const randomBase36 = randomNum.toString(36);
    const randomPart = randomBase36.slice(2, 7);
    return `${prefix}-${timestamp}-${this.idCounter}-${randomPart}`;
  }

  /**
   * Creates a deep copy of the Master Resume for a specific job application while recording provenance IDs.
   */
  public cloneFromMaster(master: ResumeDocument, title: string): ResumeDocument {
    const clonedSections: ResumeSection[] = master.sections.map((section) => {
      const clonedItems: ResumeItem[] = section.items.map((item) => {
        const clonedBullets: ResumeBullet[] = item.bullets.map((bullet) => {
          return {
            id: this.createId('bul'),
            text: bullet.text,
            isGapPlaceholder: bullet.isGapPlaceholder,
            gapId: bullet.gapId,
            sourceMasterSectionId: section.id,
            sourceMasterItemId: item.id,
            sourceMasterBulletId: bullet.id,
          };
        });

        return {
          id: this.createId('item'),
          title: item.title,
          subtitle: item.subtitle,
          dateRange: item.dateRange,
          bullets: clonedBullets,
        };
      });

      return {
        id: section.id,
        category: section.category,
        heading: section.heading,
        layout: section.layout,
        visible: section.visible,
        isCustom: section.isCustom,
        items: clonedItems,
      };
    });

    return {
      id: this.createId('resume'),
      title,
      contact: {
        ...master.contact,
        links: [...master.contact.links],
      },
      sections: clonedSections,
      gaps: [],
      updatedAt: this.nowIso(),
    };
  }

  /**
   * Updates candidate contact fields on a resume document.
   */
  public updateContact(doc: ResumeDocument, patch: Partial<ResumeContact>): ResumeDocument {
    return {
      ...doc,
      contact: {
        ...doc.contact,
        ...patch,
      },
      updatedAt: this.nowIso(),
    };
  }

  /**
   * Appends a new configurable section to the resume document.
   */
  public addSection(doc: ResumeDocument, options: AddSectionOptions): ResumeDocument {
    let category: ResumeSectionCategory = 'custom';
    if (options.category) {
      category = options.category;
    }

    let layout: ResumeSectionLayout = 'entries';
    if (options.layout) {
      layout = options.layout;
    } else if (category === 'summary') {
      layout = 'prose';
    } else if (category === 'skills' || category === 'certifications') {
      layout = 'skill_groups';
    }

    let isCustom = true;
    if (options.isCustom !== undefined) {
      isCustom = options.isCustom;
    }

    const bullets: ResumeBullet[] = [];
    if (options.initialText && options.initialText.trim()) {
      bullets.push({
        id: this.createId('bul'),
        text: options.initialText.trim(),
        isGapPlaceholder: false,
      });
    }

    const starterItem: ResumeItem = {
      id: this.createId('item'),
      title: options.heading.trim() || 'New Entry',
      bullets,
    };

    const newSection: ResumeSection = {
      id: this.createId('sec'),
      category,
      heading: options.heading.trim() || 'Custom Section',
      layout,
      visible: true,
      isCustom,
      items: [starterItem],
    };

    return {
      ...doc,
      sections: [...doc.sections, newSection],
      updatedAt: this.nowIso(),
    };
  }

  /**
   * Renames a resume section heading.
   */
  public renameSection(doc: ResumeDocument, sectionId: string, heading: string): ResumeDocument {
    const trimmed = heading.trim();
    if (!trimmed) {
      return doc;
    }

    const updatedSections = doc.sections.map((section) => {
      if (section.id === sectionId) {
        return {
          ...section,
          heading: trimmed,
        };
      }
      return section;
    });

    return {
      ...doc,
      sections: updatedSections,
      updatedAt: this.nowIso(),
    };
  }

  /**
   * Changes the layout mode (`prose`, `entries`, or `skill_groups`) for a section.
   */
  public updateSectionLayout(
    doc: ResumeDocument,
    sectionId: string,
    layout: ResumeSectionLayout
  ): ResumeDocument {
    const updatedSections = doc.sections.map((section) => {
      if (section.id === sectionId) {
        return {
          ...section,
          layout,
        };
      }
      return section;
    });

    return {
      ...doc,
      sections: updatedSections,
      updatedAt: this.nowIso(),
    };
  }

  /**
   * Moves a section one position up or down in the resume order.
   */
  public reorderSection(
    doc: ResumeDocument,
    sectionId: string,
    direction: 'up' | 'down'
  ): ResumeDocument {
    const index = doc.sections.findIndex((section) => {
      return section.id === sectionId;
    });
    if (index === -1) {
      return doc;
    }

    let targetIndex = index + 1;
    if (direction === 'up') {
      targetIndex = index - 1;
    }

    if (targetIndex < 0 || targetIndex >= doc.sections.length) {
      return doc;
    }

    const reordered = [...doc.sections];
    const currentSection = reordered[index];
    reordered[index] = reordered[targetIndex];
    reordered[targetIndex] = currentSection;

    return {
      ...doc,
      sections: reordered,
      updatedAt: this.nowIso(),
    };
  }

  /**
   * Toggles whether a section is visible in the tailored document and print view.
   */
  public toggleSectionVisibility(doc: ResumeDocument, sectionId: string): ResumeDocument {
    const updatedSections = doc.sections.map((section) => {
      if (section.id === sectionId) {
        return {
          ...section,
          visible: !section.visible,
        };
      }
      return section;
    });

    return {
      ...doc,
      sections: updatedSections,
      updatedAt: this.nowIso(),
    };
  }

  /**
   * Removes a section from the resume document.
   */
  public deleteSection(doc: ResumeDocument, sectionId: string): ResumeDocument {
    const remainingSections = doc.sections.filter((section) => {
      return section.id !== sectionId;
    });
    const remainingGaps = doc.gaps.filter((gap) => {
      return gap.sectionId !== sectionId;
    });

    return {
      ...doc,
      sections: remainingSections,
      gaps: remainingGaps,
      updatedAt: this.nowIso(),
    };
  }

  /**
   * Adds a new entry item to the specified section.
   */
  public addItem(
    doc: ResumeDocument,
    sectionId: string,
    partial: Partial<Omit<ResumeItem, 'id' | 'bullets'>> = {}
  ): ResumeDocument {
    const newItem: ResumeItem = {
      id: this.createId('item'),
      title: partial.title || 'New Role / Entry',
      subtitle: partial.subtitle,
      dateRange: partial.dateRange,
      bullets: [
        {
          id: this.createId('bul'),
          text: 'Describe your key accomplishment and measurable impact here.',
          isGapPlaceholder: false,
        },
      ],
    };

    const updatedSections = doc.sections.map((section) => {
      if (section.id === sectionId) {
        return {
          ...section,
          items: [...section.items, newItem],
        };
      }
      return section;
    });

    return {
      ...doc,
      sections: updatedSections,
      updatedAt: this.nowIso(),
    };
  }

  /**
   * Updates title, subtitle, or dateRange on an existing section item.
   */
  public updateItem(
    doc: ResumeDocument,
    sectionId: string,
    itemId: string,
    patch: Partial<Omit<ResumeItem, 'id' | 'bullets'>>
  ): ResumeDocument {
    const updatedSections = doc.sections.map((section) => {
      if (section.id !== sectionId) {
        return section;
      }
      const updatedItems = section.items.map((item) => {
        if (item.id !== itemId) {
          return item;
        }
        return {
          ...item,
          ...patch,
        };
      });
      return {
        ...section,
        items: updatedItems,
      };
    });

    return {
      ...doc,
      sections: updatedSections,
      updatedAt: this.nowIso(),
    };
  }

  /**
   * Removes an item from a section.
   */
  public deleteItem(doc: ResumeDocument, sectionId: string, itemId: string): ResumeDocument {
    const updatedSections = doc.sections.map((section) => {
      if (section.id !== sectionId) {
        return section;
      }
      const remainingItems = section.items.filter((item) => {
        return item.id !== itemId;
      });
      return {
        ...section,
        items: remainingItems,
      };
    });

    return {
      ...doc,
      sections: updatedSections,
      updatedAt: this.nowIso(),
    };
  }

  /**
   * Appends a new bullet (or gap placeholder) to an item inside a section.
   */
  public addBullet(
    doc: ResumeDocument,
    sectionId: string,
    itemId: string,
    text: string,
    isGapPlaceholder: boolean = false,
    gapId?: string
  ): ResumeDocument {
    const newBullet: ResumeBullet = {
      id: this.createId('bul'),
      text,
      isGapPlaceholder,
      gapId,
    };

    const updatedSections = doc.sections.map((section) => {
      if (section.id !== sectionId) {
        return section;
      }
      const updatedItems = section.items.map((item) => {
        if (item.id !== itemId) {
          return item;
        }
        return {
          ...item,
          bullets: [...item.bullets, newBullet],
        };
      });
      return {
        ...section,
        items: updatedItems,
      };
    });

    return {
      ...doc,
      sections: updatedSections,
      updatedAt: this.nowIso(),
    };
  }

  /**
   * Directly updates a bullet's text (and clears any gap marker if the user replaced it).
   */
  public updateBulletText(
    doc: ResumeDocument,
    sectionId: string,
    itemId: string,
    bulletId: string,
    text: string
  ): ResumeDocument {
    let resolvedGapId: string | undefined;

    const updatedSections = doc.sections.map((section) => {
      if (section.id !== sectionId) {
        return section;
      }
      const updatedItems = section.items.map((item) => {
        if (item.id !== itemId) {
          return item;
        }
        const updatedBullets = item.bullets.map((bullet) => {
          if (bullet.id !== bulletId) {
            return bullet;
          }
          if (bullet.isGapPlaceholder && bullet.gapId) {
            resolvedGapId = bullet.gapId;
          }
          return {
            ...bullet,
            text,
            isGapPlaceholder: false,
          };
        });
        return {
          ...item,
          bullets: updatedBullets,
        };
      });
      return {
        ...section,
        items: updatedItems,
      };
    });

    const updatedGaps = this.markGapStatus(doc.gaps, resolvedGapId, 'answered');

    return {
      ...doc,
      sections: updatedSections,
      gaps: updatedGaps,
      updatedAt: this.nowIso(),
    };
  }

  /**
   * Deletes a bullet from an item and marks any linked gap as `'dismissed'`.
   */
  public deleteBullet(
    doc: ResumeDocument,
    sectionId: string,
    itemId: string,
    bulletId: string
  ): ResumeDocument {
    let dismissedGapId: string | undefined;

    const updatedSections = doc.sections.map((section) => {
      if (section.id !== sectionId) {
        return section;
      }
      const updatedItems = section.items.map((item) => {
        if (item.id !== itemId) {
          return item;
        }
        const remainingBullets = item.bullets.filter((bullet) => {
          if (bullet.id === bulletId) {
            dismissedGapId = bullet.gapId;
            return false;
          }
          return true;
        });
        return {
          ...item,
          bullets: remainingBullets,
        };
      });
      return {
        ...section,
        items: updatedItems,
      };
    });

    const updatedGaps = this.markGapStatus(doc.gaps, dismissedGapId, 'dismissed');

    return {
      ...doc,
      sections: updatedSections,
      gaps: updatedGaps,
      updatedAt: this.nowIso(),
    };
  }

  /**
   * Inserts a missing-skill `[GAP]` placeholder into the target section so the user can fill it later.
   */
  public insertGapPlaceholder(
    doc: ResumeDocument,
    gap: GapPlaceholder,
    targetItemId?: string
  ): ResumeDocument {
    const gapExists = doc.gaps.some((existing) => {
      return existing.id === gap.id;
    });
    if (gapExists) {
      return doc;
    }

    const placeholderText = `[GAP: ${gap.requiredSkill}] ${gap.promptQuestion}`;
    let targetSection = doc.sections.find((section) => {
      return section.id === gap.sectionId;
    });

    if (!targetSection && doc.sections.length > 0) {
      targetSection = doc.sections[0];
    }

    if (!targetSection) {
      return doc;
    }

    const effectiveSectionId = targetSection.id;
    let effectiveItemId = targetItemId;
    let nextDoc = doc;

    if (targetSection.items.length === 0) {
      nextDoc = this.addItem(nextDoc, effectiveSectionId, {
        title: `${targetSection.heading} — Gaps`,
      });
      const refreshedSection = nextDoc.sections.find((s) => s.id === effectiveSectionId);
      if (refreshedSection && refreshedSection.items.length > 0) {
        effectiveItemId = refreshedSection.items[0].id;
      }
    } else if (!effectiveItemId) {
      effectiveItemId = targetSection.items[0].id;
    }

    if (!effectiveItemId) {
      return doc;
    }

    const alreadyHasGapBullet = this.hasBulletForGap(nextDoc, gap.id);
    if (!alreadyHasGapBullet) {
      nextDoc = this.addBullet(
        nextDoc,
        effectiveSectionId,
        effectiveItemId,
        placeholderText,
        true,
        gap.id
      );
    }

    return {
      ...nextDoc,
      gaps: [...nextDoc.gaps, { ...gap, sectionId: effectiveSectionId }],
      updatedAt: this.nowIso(),
    };
  }

  /**
   * Applies a confirmed AI edit suggestion (optionally overridden by user edits) to the resume document.
   */
  public applySuggestion(
    doc: ResumeDocument,
    suggestion: ResumeEditSuggestion,
    overrideText?: string
  ): ResumeDocument {
    let finalText = suggestion.proposedText;
    if (overrideText !== undefined && overrideText.trim()) {
      finalText = overrideText.trim();
    }

    if (suggestion.operation === 'add_section') {
      let heading = 'Additional Experience';
      if (suggestion.targetSectionHeading && suggestion.targetSectionHeading.trim()) {
        heading = suggestion.targetSectionHeading.trim();
      }
      return this.addSection(doc, {
        heading,
        category: 'custom',
        layout: 'entries',
        isCustom: true,
        initialText: finalText,
      });
    }

    if (suggestion.operation === 'insert_gap') {
      const gap: GapPlaceholder = {
        id: suggestion.targetGapId || this.createId('gap'),
        sectionId: suggestion.targetSectionId,
        requiredSkill: suggestion.targetSectionHeading || 'Required Skill',
        promptQuestion: finalText,
        status: 'open',
      };
      return this.insertGapPlaceholder(doc, gap, suggestion.targetItemId);
    }

    let nextDoc = doc;
    const targetSection = this.resolveTargetSection(nextDoc, suggestion);
    if (!targetSection) {
      return doc;
    }

    if (targetSection.items.length === 0) {
      nextDoc = this.addItem(nextDoc, targetSection.id, {
        title: targetSection.heading,
      });
    }

    const refreshedSection = this.resolveTargetSection(nextDoc, suggestion);
    if (!refreshedSection || refreshedSection.items.length === 0) {
      return doc;
    }

    const targetItem = this.resolveTargetItem(refreshedSection, suggestion);
    if (!targetItem) {
      return doc;
    }

    let resolvedGapId = suggestion.targetGapId;

    if (
      suggestion.operation === 'replace_bullet' ||
      suggestion.operation === 'fill_gap' ||
      suggestion.operation === 'update_summary'
    ) {
      const targetBullet = this.findTargetBullet(targetItem, suggestion);
      if (targetBullet) {
        if (targetBullet.gapId && !resolvedGapId) {
          resolvedGapId = targetBullet.gapId;
        }
        nextDoc = this.updateBulletText(
          nextDoc,
          refreshedSection.id,
          targetItem.id,
          targetBullet.id,
          finalText
        );
      } else {
        nextDoc = this.addBullet(nextDoc, refreshedSection.id, targetItem.id, finalText, false);
      }
    } else if (suggestion.operation === 'add_bullet') {
      nextDoc = this.addBullet(nextDoc, refreshedSection.id, targetItem.id, finalText, false);
    }

    const updatedGaps = this.markGapStatus(nextDoc.gaps, resolvedGapId, 'answered');

    return {
      ...nextDoc,
      gaps: updatedGaps,
      updatedAt: this.nowIso(),
    };
  }

  /**
   * Propagates a confirmed AI edit back into the user's Master Resume when dual-save is checked.
   */
  public syncSuggestionToMaster(
    master: ResumeDocument,
    tailoredDoc: ResumeDocument,
    suggestion: ResumeEditSuggestion,
    overrideText?: string
  ): ResumeDocument {
    let finalText = suggestion.proposedText;
    if (overrideText !== undefined && overrideText.trim()) {
      finalText = overrideText.trim();
    }

    if (suggestion.operation === 'add_section') {
      let heading = 'Additional Experience';
      if (suggestion.targetSectionHeading && suggestion.targetSectionHeading.trim()) {
        heading = suggestion.targetSectionHeading.trim();
      }
      const existingMasterSection = master.sections.find((sec) => {
        return sec.heading.toLowerCase() === heading.toLowerCase();
      });
      if (!existingMasterSection) {
        return this.addSection(master, {
          heading,
          category: 'custom',
          layout: 'entries',
          isCustom: true,
          initialText: finalText,
        });
      }
      if (existingMasterSection.items.length > 0) {
        return this.addBullet(
          master,
          existingMasterSection.id,
          existingMasterSection.items[0].id,
          finalText,
          false
        );
      }
      return master;
    }

    const tailoredSection = this.resolveTargetSection(tailoredDoc, suggestion);
    const tailoredItem = this.findTailoredItem(tailoredSection, suggestion);
    const tailoredBullet = this.findTailoredBullet(tailoredItem, suggestion);

    let masterSection = this.findMasterSection(master, tailoredSection, tailoredBullet, suggestion);
    let nextMaster = master;

    if (!masterSection) {
      let heading = 'Additional Experience';
      if (tailoredSection) {
        heading = tailoredSection.heading;
      } else if (suggestion.targetSectionHeading) {
        heading = suggestion.targetSectionHeading;
      }
      nextMaster = this.addSection(nextMaster, {
        heading,
        category: tailoredSection?.category,
        layout: tailoredSection?.layout,
        isCustom: true,
        initialText: finalText,
      });
      return nextMaster;
    }

    if (masterSection.items.length === 0) {
      let itemTitle = masterSection.heading;
      if (tailoredItem) {
        itemTitle = tailoredItem.title;
      }
      nextMaster = this.addItem(nextMaster, masterSection.id, {
        title: itemTitle,
        subtitle: tailoredItem?.subtitle,
        dateRange: tailoredItem?.dateRange,
      });
      masterSection = nextMaster.sections.find((s) => s.id === masterSection?.id);
    }

    if (!masterSection || masterSection.items.length === 0) {
      return nextMaster;
    }

    const masterItem = this.findMasterItem(masterSection, tailoredItem, tailoredBullet);
    if (!masterItem) {
      return nextMaster;
    }

    if (
      (suggestion.operation === 'replace_bullet' || suggestion.operation === 'update_summary') &&
      tailoredBullet &&
      tailoredBullet.sourceMasterBulletId
    ) {
      const sourceBulletId = tailoredBullet.sourceMasterBulletId;
      const masterHasBullet = masterItem.bullets.some((b) => b.id === sourceBulletId);
      if (masterHasBullet) {
        return this.updateBulletText(
          nextMaster,
          masterSection.id,
          masterItem.id,
          sourceBulletId,
          finalText
        );
      }
    }

    const alreadyInMaster = masterItem.bullets.some((b) => {
      return b.text.trim() === finalText.trim();
    });
    if (alreadyInMaster) {
      return nextMaster;
    }

    return this.addBullet(nextMaster, masterSection.id, masterItem.id, finalText, false);
  }

  /**
   * Resolves the target section inside `doc` by ID or fallback heading match.
   */
  private resolveTargetSection(
    doc: ResumeDocument,
    suggestion: ResumeEditSuggestion
  ): ResumeSection | undefined {
    const byId = doc.sections.find((section) => {
      return section.id === suggestion.targetSectionId;
    });
    if (byId) {
      return byId;
    }

    if (suggestion.targetSectionHeading) {
      const lowerHeading = suggestion.targetSectionHeading.toLowerCase();
      const byHeading = doc.sections.find((section) => {
        return section.heading.toLowerCase() === lowerHeading;
      });
      if (byHeading) {
        return byHeading;
      }
    }

    if (suggestion.operation === 'update_summary') {
      return doc.sections.find((section) => section.category === 'summary');
    }

    return doc.sections[0];
  }

  /**
   * Resolves the target item inside a section by ID or defaults to the first entry.
   */
  private resolveTargetItem(
    section: ResumeSection,
    suggestion: ResumeEditSuggestion
  ): ResumeItem | undefined {
    if (suggestion.targetItemId) {
      const byId = section.items.find((item) => {
        return item.id === suggestion.targetItemId;
      });
      if (byId) {
        return byId;
      }
    }
    return section.items[0];
  }

  /**
   * Locates the target bullet by ID or linked gap ID when replacing or filling a gap.
   */
  private findTargetBullet(
    item: ResumeItem,
    suggestion: ResumeEditSuggestion
  ): ResumeBullet | undefined {
    if (suggestion.targetBulletId) {
      const byId = item.bullets.find((bullet) => {
        return bullet.id === suggestion.targetBulletId;
      });
      if (byId) {
        return byId;
      }
    }

    if (suggestion.targetGapId) {
      const byGap = item.bullets.find((bullet) => {
        return bullet.gapId === suggestion.targetGapId;
      });
      if (byGap) {
        return byGap;
      }
    }

    if (suggestion.operation === 'update_summary') {
      return item.bullets[0];
    }

    return undefined;
  }

  /**
   * Updates the status of a `GapPlaceholder` matching `gapId`.
   */
  private markGapStatus(
    gaps: GapPlaceholder[],
    gapId: string | undefined,
    status: 'open' | 'answered' | 'dismissed'
  ): GapPlaceholder[] {
    if (!gapId) {
      return gaps;
    }
    return gaps.map((gap) => {
      if (gap.id === gapId) {
        return {
          ...gap,
          status,
        };
      }
      return gap;
    });
  }

  /**
   * Checks whether any bullet in the document is already bound to `gapId`.
   */
  private hasBulletForGap(doc: ResumeDocument, gapId: string): boolean {
    for (const section of doc.sections) {
      for (const item of section.items) {
        const match = item.bullets.some((bullet) => bullet.gapId === gapId);
        if (match) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Finds the tailored item referenced by `suggestion`, if present.
   */
  private findTailoredItem(
    section: ResumeSection | undefined,
    suggestion: ResumeEditSuggestion
  ): ResumeItem | undefined {
    if (!section) {
      return undefined;
    }
    return this.resolveTargetItem(section, suggestion);
  }

  /**
   * Finds the tailored bullet referenced by `suggestion`, if present.
   */
  private findTailoredBullet(
    item: ResumeItem | undefined,
    suggestion: ResumeEditSuggestion
  ): ResumeBullet | undefined {
    if (!item) {
      return undefined;
    }
    return this.findTargetBullet(item, suggestion);
  }

  /**
   * Resolves the corresponding section in the Master Resume via provenance ID, section ID, or heading.
   */
  private findMasterSection(
    master: ResumeDocument,
    tailoredSection: ResumeSection | undefined,
    tailoredBullet: ResumeBullet | undefined,
    suggestion: ResumeEditSuggestion
  ): ResumeSection | undefined {
    if (tailoredBullet && tailoredBullet.sourceMasterSectionId) {
      const bySource = master.sections.find((s) => {
        return s.id === tailoredBullet.sourceMasterSectionId;
      });
      if (bySource) {
        return bySource;
      }
    }

    if (tailoredSection) {
      const byId = master.sections.find((s) => s.id === tailoredSection.id);
      if (byId) {
        return byId;
      }
      const lower = tailoredSection.heading.toLowerCase();
      const byHeading = master.sections.find((s) => s.heading.toLowerCase() === lower);
      if (byHeading) {
        return byHeading;
      }
    }

    return master.sections.find((s) => s.id === suggestion.targetSectionId);
  }

  /**
   * Resolves the corresponding item in the Master Resume via provenance ID or title match.
   */
  private findMasterItem(
    masterSection: ResumeSection,
    tailoredItem: ResumeItem | undefined,
    tailoredBullet: ResumeBullet | undefined
  ): ResumeItem | undefined {
    if (tailoredBullet && tailoredBullet.sourceMasterItemId) {
      const bySource = masterSection.items.find((i) => {
        return i.id === tailoredBullet.sourceMasterItemId;
      });
      if (bySource) {
        return bySource;
      }
    }

    if (tailoredItem) {
      const lowerTitle = tailoredItem.title.toLowerCase();
      const byTitle = masterSection.items.find((i) => {
        return i.title.toLowerCase() === lowerTitle;
      });
      if (byTitle) {
        return byTitle;
      }
    }

    return masterSection.items[0];
  }
}
