/**
 * Big Eyes, Small Mouth (BESM) 4th Edition - Character Model & Business Logic
 */

function _getRules() {
  if (typeof BESM4E_RULES !== "undefined") return BESM4E_RULES;
  if (typeof window !== "undefined" && window.BESM4E_RULES) return window.BESM4E_RULES;
  if (typeof global !== "undefined" && global.BESM4E_RULES) return global.BESM4E_RULES;
  if (typeof require === "function") {
    try { return require("./rules.js"); } catch (e) { return null; }
  }
  return null;
}

function getTraitSortKey(item) {
  if (!item) return "";
  let key = (item.name || item.id || "").trim();
  if (item.subTrait && !key.toLowerCase().includes(item.subTrait.trim().toLowerCase())) {
    key += " " + item.subTrait.trim();
  }
  if (item.specialization && !key.toLowerCase().includes(item.specialization.trim().toLowerCase())) {
    key += " " + item.specialization.trim();
  }
  if (item.detail && !key.toLowerCase().includes(item.detail.trim().toLowerCase())) {
    key += " " + item.detail.trim();
  }
  return key;
}

function compareTraitsAlphabetically(a, b) {
  const keyA = getTraitSortKey(a);
  const keyB = getTraitSortKey(b);
  const cmp = keyA.localeCompare(keyB, undefined, { sensitivity: "base", numeric: true });
  if (cmp !== 0) return cmp;
  return (a?.id || "").localeCompare(b?.id || "", undefined, { sensitivity: "base", numeric: true });
}

if (typeof window !== "undefined") {
  window.getTraitSortKey = getTraitSortKey;
  window.compareTraitsAlphabetically = compareTraitsAlphabetically;
}
if (typeof global !== "undefined") {
  global.getTraitSortKey = getTraitSortKey;
  global.compareTraitsAlphabetically = compareTraitsAlphabetically;
}

class BESM4ECharacter {
  constructor(data = {}) {
    this.id = data.id || "char_" + Date.now() + "_" + Math.random().toString(36).substr(2, 6);
    this.name = typeof data.name === "string" ? data.name : "";
    this.player = data.player || "";
    this.campaign = data.campaign || "";
    this.concept = data.concept || "";
    this.race = typeof data.race === "string" ? data.race : "";
    this.characterClass = typeof data.characterClass === "string" ? data.characterClass : (typeof data.class === "string" ? data.class : "");
    this.appliedRaceTemplateId = data.appliedRaceTemplateId || null;
    this.appliedClassTemplateId = data.appliedClassTemplateId || null;
    this.appliedArchetypeId = data.appliedArchetypeId || null;
    this._raceStatsContrib = data._raceStatsContrib ? { ...data._raceStatsContrib } : null;
    this._classStatsContrib = data._classStatsContrib ? { ...data._classStatsContrib } : null;
    this._archetypeStatsContrib = data._archetypeStatsContrib ? { ...data._archetypeStatsContrib } : null;
    this._raceConceptContrib = data._raceConceptContrib || null;
    this._classConceptContrib = data._classConceptContrib || null;
    this._archetypeConceptContrib = data._archetypeConceptContrib || null;
    this._classGearContrib = data._classGearContrib || null;
    this._archetypeGearContrib = data._archetypeGearContrib || null;
    this.tier = data.tier || "heroic"; // heroic is the BESM "sweet spot" (75 CP)
    this.customPointBudget = typeof data.customPointBudget === "number" ? data.customPointBudget : 75;

    // Core Stats (In BESM 4E, normal human baseline is 4; blank sheet starts with 0 or 4)
    this.stats = {
      body: typeof data.stats?.body === "number" ? data.stats.body : 0,
      mind: typeof data.stats?.mind === "number" ? data.stats.mind : 0,
      soul: typeof data.stats?.soul === "number" ? data.stats.soul : 0
    };

    // Attributes, Skill Groups, Individual Skills, Defects, Weapons
    this.attributes = Array.isArray(data.attributes) ? JSON.parse(JSON.stringify(data.attributes)) : [];
    this.skillGroups = Array.isArray(data.skillGroups) ? JSON.parse(JSON.stringify(data.skillGroups)) : [];
    this.skills = Array.isArray(data.skills) ? JSON.parse(JSON.stringify(data.skills)) : [];
    this.defects = Array.isArray(data.defects) ? JSON.parse(JSON.stringify(data.defects)) : [];
    this.weapons = Array.isArray(data.weapons) ? JSON.parse(JSON.stringify(data.weapons)) : [];
    
    // Normalize any container attributes (Item, Companion, Alternate Form, Minions)
    this.normalizeContainerAttributes();

    this.gear = data.gear || "";
    this.backstory = data.backstory || "";
    this.appearance = data.appearance || "";
    this.alliesEnemies = data.alliesEnemies || "";

    // Experience & Advancement tracking
    this.earnedXP = typeof data.earnedXP === "number" ? data.earnedXP : 0;
    this.advancementLog = Array.isArray(data.advancementLog) ? JSON.parse(JSON.stringify(data.advancementLog)) : [
      {
        date: new Date().toISOString().split("T")[0],
        action: "Character Created",
        xpChange: 0,
        notes: `Created under ${this.tier.toUpperCase()} power level.`
      }
    ];

    // Live In-Play Status Tracker
    const derived = this.getDerived();
    this.currentHealth = typeof data.currentHealth === "number" ? data.currentHealth : derived.maxHealth;
    this.currentEnergy = typeof data.currentEnergy === "number" ? data.currentEnergy : derived.maxEnergy;
    this.conditions = Array.isArray(data.conditions) ? [...data.conditions] : [];
    this.sessionNotes = data.sessionNotes || "";
    this.rollHistory = Array.isArray(data.rollHistory) ? JSON.parse(JSON.stringify(data.rollHistory)) : [];

    this.createdAt = data.createdAt || new Date().toISOString();
    this.updatedAt = new Date().toISOString();

    // Attach initial snapshot for character rollback history if not already present
    if (!data.advancementLog && this.advancementLog.length > 0 && !this.advancementLog[0].snapshot) {
      this.advancementLog[0].snapshot = this.createSnapshot();
    }
  }

  /**
   * Normalize container attributes so they have valid sub-trait arrays & stats
   */
  normalizeContainerAttributes() {
    if (!Array.isArray(this.attributes)) return;
    const normalizeAttr = (attr) => {
      if (!attr) return;
      const isCont = attr.isContainer || 
                     ['item', 'companion', 'alternate_form', 'minions', 'chassis'].some(c => 
                       attr.id === c || 
                       (typeof attr.id === 'string' && attr.id.startsWith(c + '_')) || 
                       attr.attributeId === c || 
                       attr.containerType === c ||
                       (c === 'alternate_form' && attr.containerType === 'alternate')
                     );
      if (isCont) {
        attr.isContainer = true;
        if (!attr.containerType || attr.containerType === "alternate") {
          if (attr.id === "alternate_form" || (typeof attr.id === "string" && attr.id.startsWith("alternate_form_")) || attr.attributeId === "alternate_form") {
            attr.containerType = "alternate_form";
          } else if (attr.id === "item" || (typeof attr.id === "string" && attr.id.startsWith("item_")) || attr.attributeId === "item") {
            attr.containerType = "item";
          } else if (attr.id === "companion" || (typeof attr.id === "string" && attr.id.startsWith("companion_")) || attr.attributeId === "companion") {
            attr.containerType = "companion";
          } else if (attr.id === "minions" || (typeof attr.id === "string" && attr.id.startsWith("minions_")) || attr.attributeId === "minions") {
            attr.containerType = "minions";
          } else if (attr.id === "chassis" || (typeof attr.id === "string" && attr.id.startsWith("chassis_")) || attr.attributeId === "chassis") {
            attr.containerType = "chassis";
          } else {
            attr.containerType = attr.attributeId || (typeof attr.id === "string" ? attr.id.split('_')[0] : "container");
          }
        }
        if (!attr.attributeId) {
          attr.attributeId = attr.containerType;
        }
        if (!attr.containerStats) {
          attr.containerStats = { body: 0, mind: 0, soul: 0 };
        }
        if (!attr.containerTraits) {
          attr.containerTraits = { attributes: [], skillGroups: [], skills: [], defects: [], weapons: [] };
        } else {
          if (!Array.isArray(attr.containerTraits.attributes)) attr.containerTraits.attributes = [];
          if (!Array.isArray(attr.containerTraits.skillGroups)) attr.containerTraits.skillGroups = [];
          if (!Array.isArray(attr.containerTraits.skills)) attr.containerTraits.skills = [];
          if (!Array.isArray(attr.containerTraits.defects)) attr.containerTraits.defects = [];
          if (!Array.isArray(attr.containerTraits.weapons)) attr.containerTraits.weapons = [];
        }
        const normalizeDefect = (d) => {
          if (!d) return;
          const rules = typeof BESM4E_RULES !== "undefined" ? BESM4E_RULES : (typeof _getRules === "function" ? _getRules() : null);
          const baseDefId = (d.defectId || d.id || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
          const def = (rules && typeof rules.getDefectDef === "function") ? rules.getDefectDef(baseDefId) : null;
          const isCustomDef = !def && (d.isCustom || (typeof d.id === "string" && d.id.startsWith("custom_")) || (typeof d.defectId === "string" && d.defectId.startsWith("custom_")));
          if (isCustomDef) {
            if (d.detail) {
              if (!d.customDesc) d.customDesc = d.detail;
              d.detail = "";
            }
          }
          if (d.name) {
            if (d.customDesc && d.name.endsWith(` [${d.customDesc}]`)) {
              d.name = d.name.slice(0, -(` [${d.customDesc}]`.length)).trim();
            } else if (d.customDesc && d.name.endsWith(` (${d.customDesc})`)) {
              d.name = d.name.slice(0, -(` (${d.customDesc})`.length)).trim();
            }
            if (d.detail && d.name.endsWith(` [${d.detail}]`)) {
              d.name = d.name.slice(0, -(` [${d.detail}]`.length)).trim();
            } else if (d.detail && d.name.endsWith(` (${d.detail})`)) {
              d.name = d.name.slice(0, -(` (${d.detail})`.length)).trim();
            }
          }
          if (def && d.name && d.name.includes("(") && d.name.includes(")")) {
            const parenMatch = d.name.match(/^([^(]+)\s*\(([^)]+)\)$/);
            if (parenMatch) {
              const prefix = parenMatch[1].trim();
              const inner = parenMatch[2].trim();
              if (prefix.toLowerCase() === def.name.toLowerCase() && d.name.toLowerCase() !== def.name.toLowerCase()) {
                d.name = def.name;
                if (!d.detail) d.detail = inner;
              } else if (def.id === "ism" && prefix.toLowerCase() === "ism" && d.name.toLowerCase() !== def.name.toLowerCase()) {
                d.name = def.name;
                if (!d.detail) d.detail = inner.replace(/^Prejudice\s*[—\-:]\s*/i, "").trim();
              }
            }
          }
        };
        if (attr.containerTraits && Array.isArray(attr.containerTraits.attributes)) {
          attr.containerTraits.attributes.forEach(ca => {
            normalizeAttr(ca);
            const rules = typeof BESM4E_RULES !== "undefined" ? BESM4E_RULES : (typeof _getRules === "function" ? _getRules() : null);
            if (rules && typeof rules.getAttributeDef === "function") {
              const def = rules.getAttributeDef(ca.attributeId || ca.id);
              if (def && def.id !== "weapon" && def.detailLabel && !ca.detail && ca.name && ca.name.includes("(") && ca.name.includes(")")) {
                const parenMatch = ca.name.match(/^([^(]+)\s*\(([^)]+)\)$/);
                if (parenMatch && parenMatch[1].trim().toLowerCase() === def.name.toLowerCase()) {
                  ca.name = def.name;
                  ca.detail = parenMatch[2].trim();
                }
              }
            }
          });
        }
        if (attr.containerTraits && Array.isArray(attr.containerTraits.defects)) {
          attr.containerTraits.defects.forEach(cd => normalizeDefect(cd));
        }
      }
      const rules = typeof BESM4E_RULES !== "undefined" ? BESM4E_RULES : (typeof _getRules === "function" ? _getRules() : null);
      const baseId = (attr.attributeId || attr.id || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
      const isContAttr = Boolean(attr.isContainer || ['item', 'companion', 'alternate_form', 'minions', 'chassis'].some(c => baseId.startsWith(c) || attr.containerType === c));
      const isCatalogOrCont = isContAttr ||
        (rules && rules.attributes && rules.attributes.some(a => a.id === baseId || a.id === attr.id || a.id === attr.attributeId));
      const isCustomAttr = !isCatalogOrCont && (attr.isCustom || (typeof attr.id === "string" && attr.id.startsWith("custom_")) || (typeof attr.attributeId === "string" && attr.attributeId.startsWith("custom_")));

      if (isCustomAttr) {
        if (attr.detail) {
          if (!attr.customDesc) attr.customDesc = attr.detail;
          attr.detail = "";
        }
      } else if (rules && typeof rules.getAttributeDef === "function") {
        const def = rules.getAttributeDef(attr.attributeId || attr.id);
        if (def && def.id !== "weapon" && def.detailLabel && !attr.detail && attr.name && attr.name.includes("(") && attr.name.includes(")")) {
          const parenMatch = attr.name.match(/^([^(]+)\s*\(([^)]+)\)$/);
          if (parenMatch && def && parenMatch[1].trim().toLowerCase() === def.name.toLowerCase()) {
            attr.name = def.name;
            attr.detail = parenMatch[2].trim();
          }
        }
      }
      if (!isContAttr && baseId !== "weapon" && attr.name) {
        if (attr.customDesc && attr.name.endsWith(` [${attr.customDesc}]`)) {
          attr.name = attr.name.slice(0, -(` [${attr.customDesc}]`.length)).trim();
        } else if (attr.customDesc && attr.name.endsWith(` (${attr.customDesc})`)) {
          attr.name = attr.name.slice(0, -(` (${attr.customDesc})`.length)).trim();
        }
        if (attr.detail && attr.name.endsWith(` [${attr.detail}]`)) {
          attr.name = attr.name.slice(0, -(` [${attr.detail}]`.length)).trim();
        } else if (attr.detail && attr.name.endsWith(` (${attr.detail})`)) {
          attr.name = attr.name.slice(0, -(` (${attr.detail})`.length)).trim();
        }
      }
    };
    this.attributes.forEach(attr => normalizeAttr(attr));
    if (Array.isArray(this.defects)) {
      const rules = typeof BESM4E_RULES !== "undefined" ? BESM4E_RULES : (typeof _getRules === "function" ? _getRules() : null);
      this.defects.forEach(d => {
        if (!d) return;
        const baseDefId = (d.defectId || d.id || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
        const def = (rules && typeof rules.getDefectDef === "function") ? rules.getDefectDef(baseDefId) : null;
        const isCustomDef = !def && (d.isCustom || (typeof d.id === "string" && d.id.startsWith("custom_")) || (typeof d.defectId === "string" && d.defectId.startsWith("custom_")));
        if (isCustomDef) {
          if (d.detail) {
            if (!d.customDesc) d.customDesc = d.detail;
            d.detail = "";
          }
        }
        if (d.name) {
          if (d.customDesc && d.name.endsWith(` [${d.customDesc}]`)) {
            d.name = d.name.slice(0, -(` [${d.customDesc}]`.length)).trim();
          } else if (d.customDesc && d.name.endsWith(` (${d.customDesc})`)) {
            d.name = d.name.slice(0, -(` (${d.customDesc})`.length)).trim();
          }
          if (d.detail && d.name.endsWith(` [${d.detail}]`)) {
            d.name = d.name.slice(0, -(` [${d.detail}]`.length)).trim();
          } else if (d.detail && d.name.endsWith(` (${d.detail})`)) {
            d.name = d.name.slice(0, -(` (${d.detail})`.length)).trim();
          }
        }
        if (def && d.name && d.name.includes("(") && d.name.includes(")")) {
          const parenMatch = d.name.match(/^([^(]+)\s*\(([^)]+)\)$/);
          if (parenMatch) {
            const prefix = parenMatch[1].trim();
            const inner = parenMatch[2].trim();
            if (prefix.toLowerCase() === def.name.toLowerCase() && d.name.toLowerCase() !== def.name.toLowerCase()) {
              d.name = def.name;
              if (!d.detail) d.detail = inner;
            } else if (def.id === "ism" && prefix.toLowerCase() === "ism" && d.name.toLowerCase() !== def.name.toLowerCase()) {
              d.name = def.name;
              if (!d.detail) d.detail = inner.replace(/^Prejudice\s*[—\-:]\s*/i, "").trim();
            }
          }
        }
      });
    }
  }

  /**
   * Calculate Character Point cost for a specific stat value
   * BESM 4E: 1-12 costs 2 CP per point; 13+ costs 4 CP per point.
   */
  calculateStatCost(value) {
    const val = Math.max(0, parseInt(value, 10) || 0);
    if (val <= 12) {
      return val * 2;
    }
    // 12 * 2 = 24 points for first 12, then 4 per point above 12
    return 24 + ((val - 12) * 4);
  }

  /**
   * Get the maximum starting point budget based on tier or custom value
   */
  getBaseBudget() {
    const tierObj = BESM4E_RULES.tiers.find(t => t.id === this.tier);
    if (this.tier === "custom") {
      return this.customPointBudget;
    }
    return tierObj ? tierObj.defaultPoints : 75;
  }

  /**
   * Total budget = Base Tier Budget + Total Earned XP
   */
  getTotalBudget() {
    return this.getBaseBudget() + (this.earnedXP || 0);
  }

  /**
   * Calculate sub-point costs and effective character costs for a container attribute
   * Supports: Item (half normal value), Companion (10 CP budget/lvl), Alternate Form, Minions
   */
  getContainerPoints(attrOrId) {
    let attr = attrOrId;
    if (typeof attrOrId === "string") {
      attr = this.getContainerAttribute(attrOrId);
    }
    if (!attr) {
      return {
        statsCost: 0,
        attributesCost: 0,
        skillGroupsCost: 0,
        skillsCost: 0,
        defectsRefund: 0,
        weaponsCost: 0,
        netContainedPoints: 0,
        effectiveCharacterCost: 0,
        budgetAllowance: 0,
        remainingBudget: 0
      };
    }

    const stats = attr.containerStats || { body: 0, mind: 0, soul: 0 };
    const statsCost = this.calculateStatCost(stats.body) + this.calculateStatCost(stats.mind) + this.calculateStatCost(stats.soul);

    const traits = attr.containerTraits || { attributes: [], skillGroups: [], skills: [], defects: [], weapons: [] };

    const attributesCost = (traits.attributes || []).reduce((sum, a) => {
      if (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.calculateAttributeCost) {
        return sum + BESM4E_RULES.calculateAttributeCost(a).totalCost;
      }
      return sum + ((a.level || 1) * (a.costPerLevel || 1));
    }, 0);
    const skillGroupsCost = (traits.skillGroups || []).reduce((sum, s) => sum + ((s.level || 1) * (s.costPerLevel || 1)), 0);
    const skillsCost = (traits.skills || []).reduce((sum, s) => sum + ((s.level || 1) * (s.costPerLevel !== undefined ? s.costPerLevel : 1)), 0);
    const defectsRefund = (traits.defects || []).reduce((sum, d) => sum + ((d.rank || 1) * (d.refundPerRank || 1)), 0);
    // Weapons built directly into an item or companion cost 2 CP per Level plus/minus modifiers
    const weaponsCost = (traits.weapons || []).reduce((sum, w) => {
      // Avoid double-counting if the weapon was already counted as an attribute
      if ((traits.attributes || []).some(a => a.id === w.id || a.weaponId === w.id)) {
        return sum;
      }
      if (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.calculateWeaponCost) {
        return sum + BESM4E_RULES.calculateWeaponCost(w).totalCost;
      }
      return sum + ((w.level || 1) * 2);
    }, 0);

    const netContainedPoints = statsCost + attributesCost + skillGroupsCost + skillsCost + weaponsCost - defectsRefund;

    let effectiveCharacterCost = 0;
    let budgetAllowance = 0;
    let remainingBudget = 0;

    let cType = attr.containerType;
    if (!cType || cType === "alternate") {
      if (attr.id === "alternate_form" || (typeof attr.id === "string" && attr.id.startsWith("alternate_form_")) || attr.attributeId === "alternate_form") {
        cType = "alternate_form";
      } else {
        cType = attr.attributeId || (typeof attr.id === "string" ? attr.id.split('_')[0] : "container");
      }
    }
    if (cType === "item" || cType === "chassis") {
      // BESM 4E p. 101 & BESM Extras: Total point cost of all Attributes, Defects, and Weapons built into Item/Chassis, divided by two (round down, min 0)
      if (netContainedPoints > 0) {
        effectiveCharacterCost = Math.floor(netContainedPoints / 2);
      } else {
        effectiveCharacterCost = Math.max(0, Math.floor((attr.level || 0) * (attr.costPerLevel || 0.5)));
      }
      budgetAllowance = netContainedPoints;
      remainingBudget = 0;
    } else if (cType === "companion" || cType === "alternate_form") {
      effectiveCharacterCost = (attr.level || 1) * (attr.costPerLevel || 4);
      budgetAllowance = (attr.level || 1) * 10;
      remainingBudget = budgetAllowance - netContainedPoints;
    } else if (cType === "minions") {
      effectiveCharacterCost = (attr.level || 1) * (attr.costPerLevel || 2);
      budgetAllowance = Math.floor(this.getTotalBudget() / 5);
      remainingBudget = budgetAllowance - netContainedPoints;
    } else {
      effectiveCharacterCost = (attr.level || 1) * (attr.costPerLevel || 1);
    }

    return {
      statsCost,
      attributesCost,
      skillGroupsCost,
      skillsCost,
      defectsRefund,
      weaponsCost,
      netContainedPoints,
      effectiveCharacterCost,
      budgetAllowance,
      remainingBudget
    };
  }

  /**
   * Get Character Point cost for an attribute including enhancements, limiters, and container half-costs
   */
  getAttributeCost(attr) {
    if (!attr) return 0;
    if (attr.isContainer && (attr.containerType === "item" || attr.id.startsWith("item") || attr.containerType === "chassis" || attr.id.startsWith("chassis"))) {
      const itemPts = this.getContainerPoints(attr);
      return itemPts.effectiveCharacterCost;
    }
    if (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.calculateAttributeCost) {
      return BESM4E_RULES.calculateAttributeCost(attr).totalCost;
    }
    return (attr.level || 1) * (attr.costPerLevel || 1);
  }

  /**
   * Full Character Point breakdown
   */
  getPointBreakdown() {
    // Stats Cost
    const bodyCost = this.calculateStatCost(this.stats.body);
    const mindCost = this.calculateStatCost(this.stats.mind);
    const soulCost = this.calculateStatCost(this.stats.soul);
    const statsTotal = bodyCost + mindCost + soulCost;

    // Attributes Cost (Containers like Item & Chassis calculate half-cost dynamically)
    const attributesTotal = this.attributes.reduce((sum, attr) => {
      return sum + this.getAttributeCost(attr);
    }, 0);

    // Skill Groups Cost
    const skillGroupsTotal = this.skillGroups.reduce((sum, sg) => {
      const cost = (sg.level || 1) * (sg.costPerLevel || 1);
      return sum + cost;
    }, 0);

    // Individual Skills Cost (BESM 4E p. 120: 1 CP per Level)
    const skillsTotal = (this.skills || []).reduce((sum, s) => {
      const cost = (s.level || 1) * (s.costPerLevel !== undefined ? s.costPerLevel : 1);
      return sum + cost;
    }, 0);

    // Defects Refund (positive number representing points refunded to the character)
    const defectsRefund = this.defects.reduce((sum, defect) => {
      const refund = (defect.rank || 1) * (defect.refundPerRank || 1);
      return sum + refund;
    }, 0);

    // Any direct weapons not present in attributes list (fallback safety)
    let extraWeaponsTotal = 0;
    (this.weapons || []).forEach(w => {
      const hasAttr = this.attributes.some(a => a.id === w.id || a.weaponId === w.id || (a.attributeId === "weapon" && a.name === `Weapon (${w.name})`));
      if (!hasAttr) {
        extraWeaponsTotal += typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.calculateWeaponCost
          ? BESM4E_RULES.calculateWeaponCost(w).totalCost
          : ((w.level || 1) * 2);
      }
    });

    const netSpent = statsTotal + attributesTotal + extraWeaponsTotal + skillGroupsTotal + skillsTotal - defectsRefund;
    const totalBudget = this.getTotalBudget();
    const remaining = totalBudget - netSpent;

    return {
      stats: {
        body: bodyCost,
        mind: mindCost,
        soul: soulCost,
        total: statsTotal
      },
      attributesTotal,
      skillGroupsTotal,
      skillsTotal,
      defectsRefund,
      netSpent,
      baseBudget: this.getBaseBudget(),
      earnedXP: this.earnedXP,
      totalBudget,
      remaining,
      isOverBudget: remaining < 0
    };
  }

  /**
   * Calculate derived BESM 4E game statistics (Chapter 8, p. 168-171)
   */
  getDerived() {
    const body = this.stats.body || 0;
    const mind = this.stats.mind || 0;
    const soul = this.stats.soul || 0;

    // Base Combat Value (CV) = (Body + Mind + Soul) / 3
    const baseCV = Math.floor((body + mind + soul) / 3);

    // Attack Combat Value (ACV) = CV + Attack Mastery Level
    let acv = baseCV;
    this.attributes.filter(a => a.id === "attack_mastery" || a.attributeId === "attack_mastery").forEach(a => {
      acv += (a.level || 0);
    });

    // Inept Attack Defect penalty
    this.defects.filter(d => d.id === "inept_attack" || d.defectId === "inept_attack").forEach(d => {
      acv -= (d.rank || 0);
    });

    // Defence Combat Value (DCV) = CV + Defence Mastery Level
    let dcv = baseCV;
    this.attributes.filter(a => a.id === "defence_mastery" || a.attributeId === "defence_mastery").forEach(a => {
      dcv += (a.level || 0);
    });

    // Inept Defence Defect penalty
    this.defects.filter(d => d.id === "inept_defence" || d.defectId === "inept_defence").forEach(d => {
      dcv -= (d.rank || 0);
    });

    // Health Points (HP) = (Body + Soul) * 5 + (Tough Level * 10)
    let maxHealth = (body + soul) * 5;
    this.attributes.filter(a => a.id === "tough" || a.attributeId === "tough").forEach(a => {
      maxHealth += (a.level || 0) * 10;
    });

    // Fragile Defect penalty
    this.defects.filter(d => d.id === "fragile" || d.defectId === "fragile").forEach(d => {
      maxHealth -= (d.rank || 0) * 5;
    });
    maxHealth = Math.max(1, maxHealth);

    // Energy Points (EP) = (Mind + Soul) * 5 + (Energised Level * 10)
    let maxEnergy = (mind + soul) * 5;
    this.attributes.filter(a => a.id === "energised" || a.attributeId === "energised").forEach(a => {
      maxEnergy += (a.level || 0) * 10;
    });
    maxEnergy = Math.max(1, maxEnergy);

    // Damage Multiplier (DM) = Base 5 + Massive Damage Level
    let damageMultiplier = 5;
    this.attributes.filter(a => a.id === "massive_damage" || a.attributeId === "massive_damage").forEach(a => {
      damageMultiplier += (a.level || 0);
    });

    this.defects.filter(d => d.id === "reduced_damage" || d.defectId === "reduced_damage").forEach(d => {
      damageMultiplier = Math.max(1, damageMultiplier - (d.rank || 0));
    });

    // Superstrength bonus for melee/muscle attacks
    let superstrengthLevel = 0;
    this.attributes.filter(a => a.id === "superstrength" || a.attributeId === "superstrength").forEach(a => {
      superstrengthLevel += (a.level || 0);
    });

    // Armour Rating (AR) = (Armour Level * 5) + (Force Field Level * 10)
    let armorRating = 0;
    this.attributes.filter(a => a.id === "armour" || a.attributeId === "armour").forEach(a => {
      armorRating += (a.level || 0) * 5;
    });
    this.attributes.filter(a => a.id === "force_field" || a.attributeId === "force_field").forEach(a => {
      armorRating += (a.level || 0) * 10;
    });

    // Items & Chassis with Armour, Force Field, or Damage Multipliers benefit the user directly
    this.attributes.forEach(attr => {
      if (attr.isContainer && (attr.containerType === "item" || attr.id.startsWith("item") || attr.containerType === "chassis" || attr.id.startsWith("chassis"))) {
        const subAttrs = attr.containerTraits?.attributes || [];
        const subArmour = subAttrs.find(a => a.id === "armour" || a.attributeId === "armour");
        if (subArmour) armorRating += (subArmour.level || 0) * 5;
        const subFF = subAttrs.find(a => a.id === "force_field" || a.attributeId === "force_field");
        if (subFF) armorRating += (subFF.level || 0) * 10;
        const subMassive = subAttrs.find(a => a.id === "massive_damage" || a.attributeId === "massive_damage");
        if (subMassive) damageMultiplier += (subMassive.level || 0);
        const subSuperstr = subAttrs.find(a => a.id === "superstrength" || a.attributeId === "superstrength");
        if (subSuperstr) superstrengthLevel += (subSuperstr.level || 0);
      }
    });

    const meleeDamageMultiplier = damageMultiplier + superstrengthLevel;

    // Shock Threshold (damage in a single hit causing stagger)
    const shockThreshold = Math.max(10, Math.floor(maxHealth / 5));

    return {
      baseCV,
      acv,
      dcv,
      maxHealth,
      maxEnergy,
      damageMultiplier,
      meleeDamageMultiplier,
      superstrengthLevel,
      armorRating,
      shockThreshold
    };
  }

  /**
   * Determine if an attribute is an active action power that requires an action check to invoke
   */
  static isRollableAttribute(attrIdOrObj) {
    if (!attrIdOrObj) return false;
    const rawId = typeof attrIdOrObj === "string" ? attrIdOrObj : (attrIdOrObj.attributeId || attrIdOrObj.id || "");
    const baseId = rawId.replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
    return [
      "exorcism", "healing", "illusion", "mind_control", "nullify",
      "telekinesis", "telepathy", "transmute", "dynamic_powers",
      "power_flux", "supersense", "sixth_sense", "cognition",
      "data_access", "metamorphosis", "control_environment", "plant_control"
    ].includes(baseId);
  }

  /**
   * Get Initiative check modifier and components
   */
  getInitiative() {
    return this.getTraitRollInfo("cv", "initiative").totalModifier;
  }

  /**
   * Calculate roll modifier, formula breakdown, and dice mode for any rollable trait
   * Factoring all active stats, weapon enhancements, limiters, combat techniques, defects, and conditions
   * @param {string} traitType - "stat", "cv", "weapon", "skill_group", "skill", "attribute"
   * @param {string} traitId - id of the trait/stat/weapon/skill
   * @param {Object} options - optional context (e.g. { containerId, targetNumber, stat })
   */
  getTraitRollInfo(traitType, traitId, options = {}) {
    const isShocked = Array.isArray(this.conditions) && this.conditions.includes("shocked");
    const isImpaired = Array.isArray(this.conditions) && this.conditions.includes("impaired");
    const isProne = Array.isArray(this.conditions) && this.conditions.includes("prone");
    const isBlinded = Array.isArray(this.conditions) && this.conditions.includes("blinded");
    const isRestrained = Array.isArray(this.conditions) && this.conditions.includes("restrained");

    // Collect active character attributes and defects plus those inside equipped Item/Chassis containers
    const allActiveAttrs = [...(this.attributes || [])];
    const allActiveDefects = [...(this.defects || [])];
    (this.attributes || []).forEach(attr => {
      if (attr && attr.isContainer && (attr.containerType === "item" || (typeof attr.id === "string" && attr.id.startsWith("item")) || attr.containerType === "chassis" || (typeof attr.id === "string" && attr.id.startsWith("chassis")))) {
        if (Array.isArray(attr.containerTraits?.attributes)) {
          allActiveAttrs.push(...attr.containerTraits.attributes);
        }
        if (Array.isArray(attr.containerTraits?.defects)) {
          allActiveDefects.push(...attr.containerTraits.defects);
        }
      }
    });

    const hasBlindFighting = allActiveAttrs.some(a => a.id === "blind_fighting" || a.attributeId === "blind_fighting" || ((a.id === "combat_technique" || a.attributeId === "combat_technique" || (typeof a.id === "string" && a.id.startsWith("combat_technique"))) && (a.subTrait === "Blind Fighting" || (a.name && a.name.includes("Blind Fighting")))));

    let mode = "standard";
    let targetNumber = options.targetNumber !== undefined ? options.targetNumber : 10;
    let label = "Action Check";
    let total = 0;
    let parts = [];
    let statName = "";

    // 1. Core Stat Check
    if (traitType === "stat") {
      const statKey = (traitId || "body").toLowerCase();
      statName = statKey.charAt(0).toUpperCase() + statKey.slice(1);
      const baseVal = this.stats[statKey] || 0;
      total = baseVal;
      parts.push(`${statName} (${baseVal})`);

      const aug = (this.attributes || []).find(a => (a.id === "augmented" || a.attributeId === "augmented") && (a.subTrait || "").toLowerCase() === statKey);
      if (aug) {
        total += (aug.level || 0);
        parts.push(`Augmented (+${aug.level || 0})`);
      }

      // Shortcoming Defect in BESM 4E applies to a specific aspect (e.g. Gullible Mind, Weak-Willed Soul)
      // or to 'All Aspects' (Alternate Form rule, p. 120). General Core Stat Checks (2d6 + Stat) reflect
      // the character's full core stat rating unless explicitly checking a Shortcoming aspect or if the
      // shortcoming specifies All Aspects.
      if (options.includeShortcoming || options.isAspectCheck) {
        const sc = (this.defects || []).find(d => (d.id === "shortcoming" || d.defectId === "shortcoming") && (d.detail || "").toLowerCase().includes(statKey));
        if (sc) {
          total -= (sc.rank || 1);
          parts.push(`Shortcoming (-${sc.rank || 1})`);
        }
      } else {
        const scAll = (this.defects || []).find(d => (d.id === "shortcoming" || d.defectId === "shortcoming") && (d.detail || "").toLowerCase().includes(statKey) && (d.detail || "").toLowerCase().includes("all aspect"));
        if (scAll) {
          total -= (scAll.rank || 1);
          parts.push(`Shortcoming (${scAll.detail || "All Aspects"}) (-${scAll.rank || 1})`);
        }
      }

      if (isShocked) {
        total -= 1;
        parts.push("Shocked (-1)");
      }
      if (isImpaired) {
        total -= 1;
        parts.push("Impaired (-1)");
      }

      label = `${statName} Stat Check`;
    }

    // 2. Combat Values (ACV, DCV, Initiative, etc.)
    else if (traitType === "cv") {
      const derived = this.getDerived();
      const cvKey = (traitId || "acv").toLowerCase();

      if (cvKey === "acv" || cvKey === "attack") {
        total = derived.acv;
        parts.push(`ACV (${derived.acv})`);
        if (isShocked) { total -= 1; parts.push("Shocked (-1)"); }
        if (isImpaired) { total -= 1; parts.push("Impaired (-1)"); }
        if (isBlinded && !hasBlindFighting) {
          mode = "minor_obstacle";
          parts.push("Blinded (Minor Obstacle)");
        }
        label = "Attack Combat Check (ACV)";
      } else if (cvKey === "melee_attack") {
        total = derived.acv;
        parts.push(`ACV (${derived.acv})`);
        const meleeAttrs = (this.attributes || []).filter(a => a.id === "melee_attack" || a.attributeId === "melee_attack");
        const meleeLvl = meleeAttrs.reduce((sum, a) => sum + (a.level || 0), 0);
        if (meleeLvl > 0) {
          total += meleeLvl;
          parts.push(`Melee Attack (+${meleeLvl})`);
        }
        if (isShocked) { total -= 1; parts.push("Shocked (-1)"); }
        if (isImpaired) { total -= 1; parts.push("Impaired (-1)"); }
        if (isBlinded && !hasBlindFighting) {
          mode = "minor_obstacle";
          parts.push("Blinded (Minor Obstacle)");
        }
        label = "Melee Attack Combat Check";
      } else if (cvKey === "ranged_attack") {
        total = derived.acv;
        parts.push(`ACV (${derived.acv})`);
        const rangedAttrs = (this.attributes || []).filter(a => a.id === "ranged_attack" || a.attributeId === "ranged_attack");
        const rangedLvl = rangedAttrs.reduce((sum, a) => sum + (a.level || 0), 0);
        if (rangedLvl > 0) {
          total += rangedLvl;
          parts.push(`Ranged Attack (+${rangedLvl})`);
        }
        const hasDeadEye = (this.attributes || []).some(a => a.id === "dead_eye" || a.attributeId === "dead_eye" || ((a.id === "combat_technique" || a.attributeId === "combat_technique" || (typeof a.id === "string" && a.id.startsWith("combat_technique"))) && (a.subTrait === "Dead Eye" || (a.name && a.name.includes("Dead Eye")))));
        if (hasDeadEye) {
          total += 2;
          parts.push("Dead Eye (+2)");
        }
        if (isShocked) { total -= 1; parts.push("Shocked (-1)"); }
        if (isImpaired) { total -= 1; parts.push("Impaired (-1)"); }
        if (isBlinded && !hasBlindFighting) {
          mode = "minor_obstacle";
          parts.push("Blinded (Minor Obstacle)");
        }
        label = "Ranged Attack Combat Check";
      } else if (cvKey === "dcv" || cvKey === "defence") {
        total = derived.dcv;
        parts.push(`DCV (${derived.dcv})`);
        if (isProne) { total -= 2; parts.push("Prone (-2)"); }
        if (isBlinded && !hasBlindFighting) { total -= 2; parts.push("Blinded (-2)"); }
        if (isShocked) { total -= 1; parts.push("Shocked (-1)"); }
        if (isImpaired) { total -= 1; parts.push("Impaired (-1)"); }
        label = "Defence Combat Check (DCV)";
      } else if (cvKey === "melee_defence") {
        total = derived.dcv;
        parts.push(`DCV (${derived.dcv})`);
        const meleeDefAttrs = (this.attributes || []).filter(a => a.id === "melee_defence" || a.attributeId === "melee_defence");
        const meleeDefLvl = meleeDefAttrs.reduce((sum, a) => sum + (a.level || 0), 0);
        if (meleeDefLvl > 0) {
          total += meleeDefLvl;
          parts.push(`Melee Defence (+${meleeDefLvl})`);
        }
        if (isProne) { total -= 2; parts.push("Prone (-2)"); }
        if (isBlinded && !hasBlindFighting) { total -= 2; parts.push("Blinded (-2)"); }
        if (isShocked) { total -= 1; parts.push("Shocked (-1)"); }
        if (isImpaired) { total -= 1; parts.push("Impaired (-1)"); }
        label = "Melee Defence Combat Check";
      } else if (cvKey === "initiative") {
        // Initiative is a comparative roll with no Target Number unless explicitly overridden
        if (options.targetNumber === undefined) {
          targetNumber = null;
        }
        total = derived.acv;
        parts.push(`ACV (${derived.acv})`);

        // Contained Item/Chassis Attack Mastery or Inept Attack affecting ACV
        let contAtkMastery = 0;
        let contIneptAtk = 0;
        (this.attributes || []).forEach(attr => {
          if (attr && attr.isContainer && (attr.containerType === "item" || (typeof attr.id === "string" && attr.id.startsWith("item")) || attr.containerType === "chassis" || (typeof attr.id === "string" && attr.id.startsWith("chassis")))) {
            (attr.containerTraits?.attributes || []).forEach(ca => {
              if (ca.id === "attack_mastery" || ca.attributeId === "attack_mastery") {
                contAtkMastery += (ca.level || 0);
              }
            });
            (attr.containerTraits?.defects || []).forEach(cd => {
              if (cd.id === "inept_attack" || cd.defectId === "inept_attack") {
                contIneptAtk += (cd.rank || 1);
              }
            });
          }
        });
        if (contAtkMastery > 0) {
          total += contAtkMastery;
          parts.push(`Attack Mastery (+${contAtkMastery})`);
        }
        if (contIneptAtk > 0) {
          total -= contIneptAtk;
          parts.push(`Inept Attack (-${contIneptAtk})`);
        }

        // Heightened Awareness (+2 per Level across character & active Item/Chassis containers)
        const haLevel = allActiveAttrs
          .filter(a => a.id === "heightened_awareness" || a.attributeId === "heightened_awareness" || (typeof a.id === "string" && a.id.startsWith("heightened_awareness_")))
          .reduce((sum, a) => sum + (a.level || 0), 0);
        if (haLevel > 0) {
          const haBonus = haLevel * 2;
          total += haBonus;
          parts.push(`Heightened Awareness (+${haBonus})`);
        }

        // Combat Technique: Lightning Reflexes (+2 per rank; 1 rank = Minor Edge, 2+ ranks = Major Edge)
        const lrAttrs = allActiveAttrs.filter(a =>
          a.id === "lightning_reflexes" ||
          a.attributeId === "lightning_reflexes" ||
          ((a.id === "combat_technique" || a.attributeId === "combat_technique" || (typeof a.id === "string" && a.id.startsWith("combat_technique"))) &&
            (a.subTrait === "Lightning Reflexes" || (a.name && a.name.includes("Lightning Reflexes")) || (a.customDesc && a.customDesc.includes("Lightning Reflexes"))))
        );
        let lrRanks = 0;
        lrAttrs.forEach(a => {
          if (a.subTrait === "Lightning Reflexes" || a.id === "lightning_reflexes" || a.attributeId === "lightning_reflexes" || a.name === "Lightning Reflexes" || a.name === "Combat Technique (Lightning Reflexes)") {
            lrRanks += (a.level || 1);
          } else {
            lrRanks += 1;
          }
        });

        let edgeSteps = 0;
        if (lrRanks > 0) {
          const lrBonus = lrRanks * 2;
          total += lrBonus;
          edgeSteps += (lrRanks >= 2 ? 2 : 1);
          parts.push(`Lightning Reflexes (+${lrBonus}, ${lrRanks >= 2 ? "Major Edge" : "Minor Edge"})`);
        }

        // Demure Defect (-2 per Rank across character & active Item/Chassis containers)
        const demureRank = allActiveDefects
          .filter(d => d.id === "demure" || d.defectId === "demure" || (typeof d.id === "string" && d.id.startsWith("demure_")))
          .reduce((sum, d) => sum + (d.rank || 1), 0);
        if (demureRank > 0) {
          const demurePen = demureRank * 2;
          total -= demurePen;
          parts.push(`Demure (-${demurePen})`);
        }

        // Active Conditions
        if (isShocked) { total -= 1; parts.push("Shocked (-1)"); }
        if (isImpaired) { total -= 1; parts.push("Impaired (-1)"); }
        if (isRestrained) { edgeSteps -= 1; parts.push("Restrained (Minor Obstacle)"); }
        if (isBlinded && !hasBlindFighting) { edgeSteps -= 1; parts.push("Blinded (Minor Obstacle)"); }

        const clampedEdge = Math.max(-2, Math.min(2, edgeSteps));
        if (clampedEdge === 2) mode = "major_edge";
        else if (clampedEdge === 1) mode = "minor_edge";
        else if (clampedEdge === -1) mode = "minor_obstacle";
        else if (clampedEdge === -2) mode = "major_obstacle";
        else mode = "standard";

        label = "Initiative Check";
      }
    }

    // 3. Weapon Attack Check
    else if (traitType === "weapon") {
      let wpn = (this.weapons || []).find(w => w.id === traitId);
      let containerAcv = null;
      if (!wpn && options.containerId) {
        const cont = this.getContainerAttribute(options.containerId);
        if (cont && cont.containerTraits && cont.containerTraits.weapons) {
          wpn = cont.containerTraits.weapons.find(w => w.id === traitId);
          const cDer = this.getContainerDerived(options.containerId);
          if (cDer && cDer.acv) containerAcv = cDer.acv;
        }
      }
      if (!wpn) {
        // Fallback search across all weapons
        const allW = this.getAllWeapons();
        wpn = allW.find(w => w.id === traitId);
        if (wpn && wpn.containerId) {
          const cDer = this.getContainerDerived(wpn.containerId);
          if (cDer && cDer.acv) containerAcv = cDer.acv;
        }
      }
      if (!wpn) {
        // Fallback: weapon might be stored as an attribute
        const attrWpn = (this.attributes || []).find(a => a.id === traitId || a.weaponId === traitId);
        if (attrWpn) {
          wpn = {
            id: attrWpn.id,
            name: attrWpn.detail || attrWpn.name.replace(/^Weapon\s*\((.*)\)$/, '$1'),
            level: attrWpn.level,
            range: attrWpn.range || "Melee",
            attackType: attrWpn.attackType || "melee",
            enhancements: attrWpn.enhancements,
            limiters: attrWpn.limiters
          };
        }
      }

      const derived = this.getDerived();
      const acv = containerAcv !== null ? containerAcv : derived.acv;
      total = acv;
      parts.push(`ACV (${acv})`);

      const wpnName = wpn ? wpn.name : "Weapon";
      const isMelee = wpn ? (wpn.range || wpn.attackType || "").toLowerCase().includes("melee") : false;

      if (isMelee) {
        const meleeAttrs = (this.attributes || []).filter(a => a.id === "melee_attack" || a.attributeId === "melee_attack");
        const mMatch = meleeAttrs.find(a => a.detail && (wpnName.toLowerCase().includes(a.detail.toLowerCase()) || a.detail.toLowerCase().includes(wpnName.toLowerCase()))) || meleeAttrs[0];
        if (mMatch) {
          total += (mMatch.level || 0);
          parts.push(`Melee Attack (+${mMatch.level || 0})`);
        }
      } else {
        const rangedAttrs = (this.attributes || []).filter(a => a.id === "ranged_attack" || a.attributeId === "ranged_attack");
        const rMatch = rangedAttrs.find(a => a.detail && (wpnName.toLowerCase().includes(a.detail.toLowerCase()) || a.detail.toLowerCase().includes(wpnName.toLowerCase()))) || rangedAttrs[0];
        if (rMatch) {
          total += (rMatch.level || 0);
          parts.push(`Ranged Attack (+${rMatch.level || 0})`);
        }
        const hasDeadEye = (this.attributes || []).some(a => a.id === "dead_eye" || a.attributeId === "dead_eye" || ((a.id === "combat_technique" || a.attributeId === "combat_technique" || (typeof a.id === "string" && a.id.startsWith("combat_technique"))) && (a.subTrait === "Dead Eye" || (a.name && a.name.includes("Dead Eye")))));
        if (hasDeadEye) {
          total += 2;
          parts.push("Dead Eye (+2)");
        }
      }

      // Check Accurate enhancement
      let accRanks = 0;
      if (wpn) {
        if (Array.isArray(wpn.enhancements)) {
          const acc = wpn.enhancements.find(e => (e.id || e.name || "").toLowerCase() === "accurate");
          if (acc) accRanks = acc.rank || 1;
        } else if (typeof wpn.enhancements === "string" && wpn.enhancements.toLowerCase().includes("accurate")) {
          const m = wpn.enhancements.match(/accurate\s*(\d+)?/i);
          accRanks = m && m[1] ? parseInt(m[1], 10) : 1;
        }
      }
      if (accRanks > 0) {
        total += accRanks;
        parts.push(`Accurate (+${accRanks})`);
      }

      // Check Inaccurate limiter
      let inaccRanks = 0;
      if (wpn) {
        if (Array.isArray(wpn.limiters)) {
          const inacc = wpn.limiters.find(l => (l.id || l.name || "").toLowerCase() === "inaccurate");
          if (inacc) inaccRanks = inacc.rank || 1;
        } else if (typeof wpn.limiters === "string" && wpn.limiters.toLowerCase().includes("inaccurate")) {
          const m = wpn.limiters.match(/inaccurate\s*(\d+)?/i);
          inaccRanks = m && m[1] ? parseInt(m[1], 10) : 1;
        }
      }
      if (inaccRanks > 0) {
        total -= inaccRanks;
        parts.push(`Inaccurate (-${inaccRanks})`);
      }

      if (isShocked) { total -= 1; parts.push("Shocked (-1)"); }
      if (isImpaired) { total -= 1; parts.push("Impaired (-1)"); }
      if (isBlinded && !hasBlindFighting) {
        mode = "minor_obstacle";
        parts.push("Blinded (Minor Obstacle)");
      }

      label = `${wpnName} Attack Check`;
    }

    // 4. Skill Group Check
    else if (traitType === "skill_group") {
      let sg = (this.skillGroups || []).find(g => g.id === traitId);
      if (!sg && options.containerId) {
        const cont = this.getContainerAttribute(options.containerId);
        if (cont && cont.containerTraits && cont.containerTraits.skillGroups) {
          sg = cont.containerTraits.skillGroups.find(g => g.id === traitId);
        }
      }
      const sgName = sg ? sg.name : (traitId || "Skill Group");
      const sgLvl = sg ? (sg.level || 0) : 0;

      const groupStatMap = {
        adventuring: "Body",
        detective: "Mind",
        military: "Mind",
        scientific: "Mind",
        social: "Soul",
        street: "Mind",
        technical: "Mind",
        academic: "Mind",
        artistic: "Soul",
        domestic: "Mind",
        professional: "Mind"
      };
      statName = options.stat || groupStatMap[traitId] || "Mind";
      const baseVal = this.stats[statName.toLowerCase()] || 0;
      total = baseVal + sgLvl;
      parts.push(`${statName} (${baseVal})`);
      parts.push(`${sgName} Group (+${sgLvl})`);

      if (isShocked) { total -= 1; parts.push("Shocked (-1)"); }
      if (isImpaired) { total -= 1; parts.push("Impaired (-1)"); }

      label = `${sgName} Skill Group Check (${statName})`;
    }

    // 5. Individual Skill Check
    else if (traitType === "skill") {
      let sk = (this.skills || []).find(s => s.id === traitId || s.skillId === traitId);
      if (!sk && options.containerId) {
        const cont = this.getContainerAttribute(options.containerId);
        if (cont && cont.containerTraits && cont.containerTraits.skills) {
          sk = cont.containerTraits.skills.find(s => s.id === traitId || s.skillId === traitId);
        }
      }
      const skName = sk ? sk.name : "Skill";
      const skLvl = sk ? (sk.level || 0) : 0;
      statName = options.stat || (sk ? sk.stat : "Mind") || "Mind";
      const baseVal = this.stats[statName.toLowerCase()] || 0;
      parts.push(`${statName} (${baseVal})`);
      parts.push(`${skName} (+${skLvl})`);
      total = baseVal + skLvl;

      // BESM 4E Skill Group synergy: if character also possesses the skill group containing this skill
      if (sk && (sk.groupId || sk.groupName)) {
        const grp = (this.skillGroups || []).find(g => g.id === sk.groupId || (sk.groupName && g.name.toLowerCase() === sk.groupName.toLowerCase()));
        if (grp && grp.level) {
          const lower = Math.min(skLvl, grp.level);
          if (lower > 0) {
            total += lower;
            parts.push(`${grp.name} Synergy (+${lower})`);
          }
        }
      }

      // Perception bonus from Heightened Awareness
      if (sk && (sk.id === "listening" || sk.id === "search" || sk.id === "urban_tracking" || sk.id === "wilderness_tracking")) {
        const ha = (this.attributes || []).find(a => a.id === "heightened_awareness" || a.attributeId === "heightened_awareness");
        if (ha) {
          const haBonus = (ha.level || 0) * 2;
          total += haBonus;
          parts.push(`Heightened Awareness (+${haBonus})`);
        }
      }

      if (isShocked) { total -= 1; parts.push("Shocked (-1)"); }
      if (isImpaired) { total -= 1; parts.push("Impaired (-1)"); }

      const spec = sk && sk.specialization ? ` (${sk.specialization})` : "";
      label = `${skName}${spec} (${statName}) Skill Check`;
    }

    // 6. Active Rollable Power / Attribute
    else if (traitType === "attribute") {
      let attr = (this.attributes || []).find(a => a.id === traitId || a.attributeId === traitId);
      if (!attr && options.containerId) {
        const cont = this.getContainerAttribute(options.containerId);
        if (cont && cont.containerTraits && cont.containerTraits.attributes) {
          attr = cont.containerTraits.attributes.find(a => a.id === traitId || a.attributeId === traitId);
        }
      }
      const attrName = attr ? attr.name : "Power";
      const attrLvl = attr ? (attr.level || 0) : 0;
      const baseAttrId = ((attr ? (attr.attributeId || attr.id) : traitId) || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();

      const attrStatMap = {
        exorcism: "Soul",
        healing: "Soul",
        illusion: "Mind",
        mind_control: "Soul",
        nullify: "Soul",
        telekinesis: "Mind",
        telepathy: "Soul",
        transmute: "Soul",
        dynamic_powers: "Soul",
        power_flux: "Soul",
        supersense: "Mind",
        sixth_sense: "Mind",
        cognition: "Mind",
        data_access: "Mind",
        metamorphosis: "Soul",
        control_environment: "Soul",
        plant_control: "Soul"
      };
      statName = options.stat || attrStatMap[baseAttrId] || "Soul";
      const baseVal = this.stats[statName.toLowerCase()] || 0;
      total = baseVal + attrLvl;
      parts.push(`${statName} (${baseVal})`);
      parts.push(`${attrName} (+${attrLvl})`);

      // Enhancements: Accurate or Potent
      if (attr && Array.isArray(attr.enhancements)) {
        const enh = attr.enhancements.find(e => ["accurate", "potent"].includes((e.id || e.name || "").toLowerCase()));
        if (enh) {
          total += (enh.rank || 1);
          parts.push(`${enh.name} (+${enh.rank || 1})`);
        }
      }

      // Limiters: Inaccurate or Slow
      if (attr && Array.isArray(attr.limiters)) {
        const lim = attr.limiters.find(l => ["inaccurate", "slow"].includes((l.id || l.name || "").toLowerCase()));
        if (lim) {
          total -= (lim.rank || 1);
          parts.push(`${lim.name} (-${lim.rank || 1})`);
        }
      }

      if (isShocked) { total -= 1; parts.push("Shocked (-1)"); }
      if (isImpaired) { total -= 1; parts.push("Impaired (-1)"); }

      label = `${attrName} Power Check (${statName})`;
    }

    const breakdownStr = parts.length > 0
      ? `${parts.join(" + ").replace(/\+ -/g, "- ")} = ${total >= 0 ? "+" + total : total}`
      : `${total >= 0 ? "+" + total : total}`;

    return {
      traitType,
      traitId,
      label,
      stat: statName,
      baseModifier: total,
      modifier: total,
      totalModifier: total,
      breakdown: breakdownStr,
      mode,
      targetNumber,
      noTarget: targetNumber === null,
      isInitiative: traitType === "cv" && (traitId || "").toLowerCase() === "initiative"
    };
  }

  /**
   * Set stat value
   */
  setStat(statName, value) {
    if (["body", "mind", "soul"].includes(statName)) {
      this.stats[statName] = Math.max(0, Math.min(30, parseInt(value, 10) || 0));
      this.updatedAt = new Date().toISOString();
    }
  }

  /**
   * Set all stats to standard adult human average (Body 4, Mind 4, Soul 4)
   */
  setHumanAverageStats() {
    this.stats.body = 4;
    this.stats.mind = 4;
    this.stats.soul = 4;
    this.updatedAt = new Date().toISOString();
  }

  /**
   * Attribute Management
   */
  addAttribute(attributeDef, level = 1, customName = null, customDesc = null, subTrait = "", detail = "") {
    const isCont = attributeDef.isContainer || 
                   ['item', 'companion', 'alternate_form', 'minions', 'chassis'].some(c => 
                     attributeDef.id === c || 
                     (typeof attributeDef.id === 'string' && attributeDef.id.startsWith(c + '_')) || 
                     attributeDef.containerType === c
                   );

    const defLookup = typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.getAttributeDef ? BESM4E_RULES.getAttributeDef(attributeDef.id) : null;
    const allowsMulti = isCont || attributeDef.allowMultiple || (defLookup && defLookup.allowMultiple) || (defLookup && defLookup.subTraits && defLookup.subTraits.length > 0) || (defLookup && !!defLookup.detailLabel);

    // If it's a container or allows multiple and an instance already exists, generate a unique ID
    let attrId = attributeDef.id;
    if (allowsMulti && this.attributes.some(a => a.id === attrId)) {
      const baseId = attributeDef.id.replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '');
      attrId = `${baseId}_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
    }

    const targetLevel = attributeDef.level !== undefined ? attributeDef.level : level;
    const existing = this.attributes.find(a => a.id === attrId);
    if (existing) {
      const inc = (attributeDef.level !== undefined && level === 1) ? attributeDef.level : (level || 1);
      existing.level = Math.min(attributeDef.maxLevel || 20, existing.level + inc);
      const wpn = this.weapons.find(w => w.id === attrId || w.id === existing.weaponId);
      if (wpn) {
        wpn.level = existing.level;
      }
    } else {
      const baseAttrId = (attributeDef.attributeId || attributeDef.id || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
      const isCatalog = isCont || (defLookup !== null) || (BESM4E_RULES.attributes && BESM4E_RULES.attributes.some(a => a.id === baseAttrId || a.id === attributeDef.id || a.id === attributeDef.attributeId));
      const isCustomAttr = !isCatalog && (attributeDef.isCustom || (typeof attributeDef.id === "string" && attributeDef.id.startsWith("custom_")) || (typeof attributeDef.attributeId === "string" && attributeDef.attributeId.startsWith("custom_")));

      const chosenSubTrait = subTrait || attributeDef.subTrait || (defLookup && defLookup.subTraits ? defLookup.subTraits[0] : "");
      let chosenDetail = isCustomAttr ? "" : (detail || attributeDef.detail || "");
      let attrName = customName || attributeDef.name;
      let effectiveCustomDesc = customDesc || attributeDef.customDesc || attributeDef.description || (defLookup ? defLookup.description : "");
      if (isCustomAttr) {
        if (attributeDef.detail && !effectiveCustomDesc) {
          effectiveCustomDesc = attributeDef.detail;
        }
      } else if (!chosenDetail && defLookup && defLookup.id !== "weapon" && defLookup.detailLabel && attrName && attrName.includes("(") && attrName.includes(")")) {
        const parenMatch = attrName.match(/^([^(]+)\s*\(([^)]+)\)$/);
        if (parenMatch && parenMatch[1].trim().toLowerCase() === defLookup.name.toLowerCase()) {
          attrName = defLookup.name;
          chosenDetail = parenMatch[2].trim();
        }
      }
      if (!isCont && baseAttrId !== "weapon" && attrName) {
        if (effectiveCustomDesc && attrName.endsWith(` [${effectiveCustomDesc}]`)) {
          attrName = attrName.slice(0, -(` [${effectiveCustomDesc}]`.length)).trim();
        } else if (effectiveCustomDesc && attrName.endsWith(` (${effectiveCustomDesc})`)) {
          attrName = attrName.slice(0, -(` (${effectiveCustomDesc})`.length)).trim();
        }
        if (chosenDetail && attrName.endsWith(` [${chosenDetail}]`)) {
          attrName = attrName.slice(0, -(` [${chosenDetail}]`.length)).trim();
        } else if (chosenDetail && attrName.endsWith(` (${chosenDetail})`)) {
          attrName = attrName.slice(0, -(` (${chosenDetail})`.length)).trim();
        }
      }
      const newAttr = {
        id: attrId,
        attributeId: defLookup ? defLookup.id : attributeDef.id,
        name: attrName,
        category: attributeDef.category || (defLookup ? defLookup.category : "supernatural"),
        level: Math.min(attributeDef.maxLevel || 20, targetLevel),
        costPerLevel: attributeDef.costPerLevel !== undefined ? attributeDef.costPerLevel : (defLookup ? defLookup.costPerLevel : 2),
        subTrait: chosenSubTrait,
        detail: chosenDetail,
        customDesc: effectiveCustomDesc,
        isCustom: isCustomAttr
      };

      if (Array.isArray(attributeDef.enhancements)) {
        newAttr.enhancements = JSON.parse(JSON.stringify(attributeDef.enhancements));
      }
      if (Array.isArray(attributeDef.limiters)) {
        newAttr.limiters = JSON.parse(JSON.stringify(attributeDef.limiters));
      }

      if (isCont) {
        newAttr.isContainer = true;
        newAttr.containerType = attributeDef.containerType || (
          (attributeDef.id === "alternate_form" || (typeof attributeDef.id === "string" && attributeDef.id.startsWith("alternate_form_")))
            ? "alternate_form"
            : (attributeDef.attributeId || attributeDef.id)
        );
        newAttr.containerStats = attributeDef.containerStats ? { ...attributeDef.containerStats } : { body: 0, mind: 0, soul: 0 };
        newAttr.containerTraits = attributeDef.containerTraits ? JSON.parse(JSON.stringify(attributeDef.containerTraits)) : {
          attributes: [],
          skillGroups: [],
          skills: [],
          defects: [],
          weapons: []
        };
        if (!Array.isArray(newAttr.containerTraits.attributes)) newAttr.containerTraits.attributes = [];
        if (!Array.isArray(newAttr.containerTraits.skillGroups)) newAttr.containerTraits.skillGroups = [];
        if (!Array.isArray(newAttr.containerTraits.skills)) newAttr.containerTraits.skills = [];
        if (!Array.isArray(newAttr.containerTraits.defects)) newAttr.containerTraits.defects = [];
        if (!Array.isArray(newAttr.containerTraits.weapons)) newAttr.containerTraits.weapons = [];
      } else if (newAttr.attributeId === "weapon" || newAttr.id === "weapon" || (typeof newAttr.id === "string" && newAttr.id.startsWith("weapon_"))) {
        newAttr.weaponId = newAttr.id;
        newAttr.isWeaponAttr = true;
        newAttr.acceptsModifiers = true;
        newAttr.modifierType = "weapon";
        if (!Array.isArray(newAttr.enhancements)) newAttr.enhancements = [];
        if (!Array.isArray(newAttr.limiters)) newAttr.limiters = [];
        if (!this.weapons.some(w => w.id === newAttr.id || w.id === newAttr.weaponId)) {
          const rawName = newAttr.detail || (customName ? customName.replace(/^Weapon\s*\((.*)\)$/, '$1') : "Weapon Attack");
          this.weapons.push({
            id: newAttr.id,
            name: rawName,
            level: newAttr.level,
            range: newAttr.range || "25m",
            attackType: newAttr.attackType || "ranged",
            enhancements: newAttr.enhancements,
            limiters: newAttr.limiters,
            notes: newAttr.customDesc || ""
          });
        }
      }

      this.attributes.push(newAttr);
    }
    this.updatedAt = new Date().toISOString();
  }

  updateAttributeLevel(attrId, newLevel) {
    const item = this.attributes.find(a => a.id === attrId);
    if (item) {
      const parsedLevel = parseInt(newLevel, 10);
      if (isNaN(parsedLevel) || parsedLevel < 1) {
        // Don't allow an attribute's rank to be reduced to zero. Require manual deletion.
        return false;
      }
      item.level = parsedLevel;
      const wpn = this.weapons.find(w => w.id === attrId || w.id === item.weaponId);
      if (wpn) {
        wpn.level = parsedLevel;
      }
      this.updatedAt = new Date().toISOString();
      return true;
    }
    return false;
  }

  updateAttributeSubTrait(attrId, subTrait) {
    const item = this.attributes.find(a => a.id === attrId);
    if (item) {
      item.subTrait = subTrait || "";
      this.updatedAt = new Date().toISOString();
      return true;
    }
    return false;
  }

  updateAttributeDetail(attrId, detail) {
    const item = this.attributes.find(a => a.id === attrId);
    if (item) {
      item.detail = detail || "";
      this.attributes.sort(compareTraitsAlphabetically);
      this.updatedAt = new Date().toISOString();
      return true;
    }
    return false;
  }

  updateAttributeDescription(attrId, customDesc) {
    const item = this.attributes.find(a => a.id === attrId);
    if (item) {
      item.customDesc = typeof customDesc === "string" ? customDesc : "";
      const wpn = this.weapons.find(w => w.id === attrId || w.id === item.weaponId);
      if (wpn) {
        wpn.notes = item.customDesc;
      }
      this.updatedAt = new Date().toISOString();
      return true;
    }
    return false;
  }

  removeAttribute(attrId) {
    const item = this.attributes.find(a => a.id === attrId);
    const weaponId = item ? (item.weaponId || item.id) : attrId;
    this.attributes = this.attributes.filter(a => a.id !== attrId);
    if (weaponId) {
      this.weapons = this.weapons.filter(w => w.id !== weaponId && w.id !== attrId);
    }
    this.updatedAt = new Date().toISOString();
  }

  /**
   * Attribute Enhancements & Limiters Management
   */
  addAttributeEnhancement(attrId, enhIdOrName, rank = 1, description = "") {
    const attr = this.attributes.find(a => a.id === attrId || a.weaponId === attrId);
    if (!attr) return false;
    const baseId = (attr.attributeId || attr.id || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
    const legalList = typeof BESM4E_RULES !== "undefined" ? BESM4E_RULES.getLegalEnhancementsForAttribute(baseId) : [];
    if (legalList.length === 0) return false;

    const lower = (typeof enhIdOrName === "string" ? enhIdOrName : (enhIdOrName.id || enhIdOrName.name || "")).toLowerCase();
    const def = legalList.find(e => e.id.toLowerCase() === lower || e.name.toLowerCase() === lower);
    if (!def) return false;

    if (!Array.isArray(attr.enhancements)) {
      attr.enhancements = typeof attr.enhancements === "string" && attr.enhancements !== "None"
        ? (BESM4E_RULES.calculateAttributeCost ? BESM4E_RULES.calculateAttributeCost(attr).enhancements : [])
        : [];
    }

    const rk = typeof enhIdOrName === "object" && enhIdOrName.rank ? Math.max(1, parseInt(enhIdOrName.rank, 10)) : Math.max(1, parseInt(rank, 10) || 1);
    const desc = (typeof enhIdOrName === "object" && (enhIdOrName.description || enhIdOrName.detail || enhIdOrName.customDesc)) || description || "";
    const isUnique = def.id === "unique_enhancement";

    if (isUnique) {
      const instanceId = (typeof enhIdOrName === "object" && enhIdOrName.instanceId) || `unique_enhancement_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
      attr.enhancements.push({
        id: def.id,
        instanceId: instanceId,
        name: def.name,
        rank: Math.min(def.maxRank || 5, rk),
        maxRank: def.maxRank || 5,
        costPerRank: def.costPerRank || 1,
        description: desc
      });
    } else {
      const existing = attr.enhancements.find(e => (e.id && e.id.toLowerCase() === def.id.toLowerCase()) || (e.name && e.name.toLowerCase() === def.name.toLowerCase()));
      if (existing) {
        existing.rank = Math.min(def.maxRank || 5, existing.rank + rk);
        existing.maxRank = def.maxRank || 5;
      } else {
        const enhObj = {
          id: def.id,
          name: def.name,
          rank: Math.min(def.maxRank || 5, rk),
          maxRank: def.maxRank || 5,
          costPerRank: def.costPerRank || 1
        };
        if (desc) enhObj.description = desc;
        attr.enhancements.push(enhObj);
      }
    }

    const wpn = this.weapons.find(w => w.id === attrId || w.id === attr.id || w.id === attr.weaponId);
    if (wpn) {
      wpn.enhancements = JSON.parse(JSON.stringify(attr.enhancements));
    }

    this.updatedAt = new Date().toISOString();
    return true;
  }

  removeAttributeEnhancement(attrId, enhIdOrName) {
    const attr = this.attributes.find(a => a.id === attrId || a.weaponId === attrId);
    if (!attr || !Array.isArray(attr.enhancements)) return false;
    const lower = (enhIdOrName || "").toLowerCase();
    attr.enhancements = attr.enhancements.filter(e => {
      if (e.instanceId && e.instanceId.toLowerCase() === lower) return false;
      if (!e.instanceId && ((e.id && e.id.toLowerCase() === lower) || (e.name && e.name.toLowerCase() === lower))) return false;
      if (e.id && e.id.toLowerCase() === lower && attr.enhancements.filter(x => (x.id || "").toLowerCase() === lower).length === 1) return false;
      return true;
    });

    const wpn = this.weapons.find(w => w.id === attrId || w.id === attr.id || w.id === attr.weaponId);
    if (wpn) {
      wpn.enhancements = JSON.parse(JSON.stringify(attr.enhancements));
    }

    this.updatedAt = new Date().toISOString();
    return true;
  }

  updateAttributeEnhancementRank(attrId, enhIdOrName, deltaOrNewRank, isDelta = false) {
    const attr = this.attributes.find(a => a.id === attrId || a.weaponId === attrId);
    if (!attr || !Array.isArray(attr.enhancements)) return false;
    const lower = (enhIdOrName || "").toLowerCase();
    const item = attr.enhancements.find(e => (e.instanceId && e.instanceId.toLowerCase() === lower) || (e.id && e.id.toLowerCase() === lower) || (e.name && e.name.toLowerCase() === lower));
    if (!item) return false;

    let newVal;
    if (isDelta || deltaOrNewRank === -1 || (typeof deltaOrNewRank === "string" && (deltaOrNewRank.startsWith("+") || deltaOrNewRank.startsWith("-")))) {
      newVal = item.rank + parseInt(deltaOrNewRank, 10);
    } else {
      newVal = parseInt(deltaOrNewRank, 10);
    }

    if (isNaN(newVal) || newVal <= 0) {
      return this.removeAttributeEnhancement(attrId, item.instanceId || enhIdOrName);
    } else {
      const baseId = (attr.attributeId || attr.id || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
      const def = (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.getModifierDef)
        ? BESM4E_RULES.getModifierDef(baseId, "enhancement", item.id || item.name || enhIdOrName)
        : null;
      const maxRank = (def && def.maxRank) || item.maxRank || 5;
      item.rank = Math.min(maxRank, newVal);
      item.maxRank = maxRank;
      const wpn = this.weapons.find(w => w.id === attrId || w.id === attr.id || w.id === attr.weaponId);
      if (wpn) {
        wpn.enhancements = JSON.parse(JSON.stringify(attr.enhancements));
      }
      this.updatedAt = new Date().toISOString();
      return true;
    }
  }

  updateAttributeEnhancementDescription(attrId, enhIdOrName, description) {
    const attr = this.attributes.find(a => a.id === attrId || a.weaponId === attrId);
    if (!attr || !Array.isArray(attr.enhancements)) return false;
    const lower = (enhIdOrName || "").toLowerCase();
    const item = attr.enhancements.find(e => (e.instanceId && e.instanceId.toLowerCase() === lower) || (e.id && e.id.toLowerCase() === lower) || (e.name && e.name.toLowerCase() === lower));
    if (!item) return false;
    item.description = typeof description === "string" ? description.trim() : "";
    const wpn = this.weapons.find(w => w.id === attrId || w.id === attr.id || w.id === attr.weaponId);
    if (wpn) {
      wpn.enhancements = JSON.parse(JSON.stringify(attr.enhancements));
    }
    this.updatedAt = new Date().toISOString();
    return true;
  }

  addAttributeLimiter(attrId, limIdOrName, rank = 1, description = "") {
    const attr = this.attributes.find(a => a.id === attrId || a.weaponId === attrId);
    if (!attr) return false;
    const baseId = (attr.attributeId || attr.id || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
    const legalList = typeof BESM4E_RULES !== "undefined" ? BESM4E_RULES.getLegalLimitersForAttribute(baseId) : [];
    if (legalList.length === 0) return false;

    const lower = (typeof limIdOrName === "string" ? limIdOrName : (limIdOrName.id || limIdOrName.name || "")).toLowerCase();
    const def = legalList.find(l => l.id.toLowerCase() === lower || l.name.toLowerCase() === lower);
    if (!def) return false;

    if (!Array.isArray(attr.limiters)) {
      attr.limiters = typeof attr.limiters === "string" && attr.limiters !== "None"
        ? (BESM4E_RULES.calculateAttributeCost ? BESM4E_RULES.calculateAttributeCost(attr).limiters : [])
        : [];
    }

    const rk = typeof limIdOrName === "object" && limIdOrName.rank ? Math.max(1, parseInt(limIdOrName.rank, 10)) : Math.max(1, parseInt(rank, 10) || 1);
    const desc = (typeof limIdOrName === "object" && (limIdOrName.description || limIdOrName.detail || limIdOrName.customDesc)) || description || "";
    const isUnique = def.id === "unique_limiter";

    if (isUnique) {
      const instanceId = (typeof limIdOrName === "object" && limIdOrName.instanceId) || `unique_limiter_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
      attr.limiters.push({
        id: def.id,
        instanceId: instanceId,
        name: def.name,
        rank: Math.min(def.maxRank || 5, rk),
        maxRank: def.maxRank || 5,
        refundPerRank: def.refundPerRank || 1,
        description: desc
      });
    } else {
      const existing = attr.limiters.find(l => (l.id && l.id.toLowerCase() === def.id.toLowerCase()) || (l.name && l.name.toLowerCase() === def.name.toLowerCase()));
      if (existing) {
        existing.rank = Math.min(def.maxRank || 5, existing.rank + rk);
        existing.maxRank = def.maxRank || 5;
      } else {
        const limObj = {
          id: def.id,
          name: def.name,
          rank: Math.min(def.maxRank || 5, rk),
          maxRank: def.maxRank || 5,
          refundPerRank: def.refundPerRank || 1
        };
        if (desc) limObj.description = desc;
        attr.limiters.push(limObj);
      }
    }

    const wpn = this.weapons.find(w => w.id === attrId || w.id === attr.id || w.id === attr.weaponId);
    if (wpn) {
      wpn.limiters = JSON.parse(JSON.stringify(attr.limiters));
    }

    this.updatedAt = new Date().toISOString();
    return true;
  }

  removeAttributeLimiter(attrId, limIdOrName) {
    const attr = this.attributes.find(a => a.id === attrId || a.weaponId === attrId);
    if (!attr || !Array.isArray(attr.limiters)) return false;
    const lower = (limIdOrName || "").toLowerCase();
    attr.limiters = attr.limiters.filter(l => {
      if (l.instanceId && l.instanceId.toLowerCase() === lower) return false;
      if (!l.instanceId && ((l.id && l.id.toLowerCase() === lower) || (l.name && l.name.toLowerCase() === lower))) return false;
      if (l.id && l.id.toLowerCase() === lower && attr.limiters.filter(x => (x.id || "").toLowerCase() === lower).length === 1) return false;
      return true;
    });

    const wpn = this.weapons.find(w => w.id === attrId || w.id === attr.id || w.id === attr.weaponId);
    if (wpn) {
      wpn.limiters = JSON.parse(JSON.stringify(attr.limiters));
    }

    this.updatedAt = new Date().toISOString();
    return true;
  }

  updateAttributeLimiterRank(attrId, limIdOrName, deltaOrNewRank, isDelta = false) {
    const attr = this.attributes.find(a => a.id === attrId || a.weaponId === attrId);
    if (!attr || !Array.isArray(attr.limiters)) return false;
    const lower = (limIdOrName || "").toLowerCase();
    const item = attr.limiters.find(l => (l.instanceId && l.instanceId.toLowerCase() === lower) || (l.id && l.id.toLowerCase() === lower) || (l.name && l.name.toLowerCase() === lower));
    if (!item) return false;

    let newVal;
    if (isDelta || deltaOrNewRank === -1 || (typeof deltaOrNewRank === "string" && (deltaOrNewRank.startsWith("+") || deltaOrNewRank.startsWith("-")))) {
      newVal = item.rank + parseInt(deltaOrNewRank, 10);
    } else {
      newVal = parseInt(deltaOrNewRank, 10);
    }

    if (isNaN(newVal) || newVal <= 0) {
      return this.removeAttributeLimiter(attrId, item.instanceId || limIdOrName);
    } else {
      const baseId = (attr.attributeId || attr.id || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
      const def = (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.getModifierDef)
        ? BESM4E_RULES.getModifierDef(baseId, "limiter", item.id || item.name || limIdOrName)
        : null;
      const maxRank = (def && def.maxRank) || item.maxRank || 5;
      item.rank = Math.min(maxRank, newVal);
      item.maxRank = maxRank;
      const wpn = this.weapons.find(w => w.id === attrId || w.id === attr.id || w.id === attr.weaponId);
      if (wpn) {
        wpn.limiters = JSON.parse(JSON.stringify(attr.limiters));
      }
      this.updatedAt = new Date().toISOString();
      return true;
    }
  }

  updateAttributeLimiterDescription(attrId, limIdOrName, description) {
    const attr = this.attributes.find(a => a.id === attrId || a.weaponId === attrId);
    if (!attr || !Array.isArray(attr.limiters)) return false;
    const lower = (limIdOrName || "").toLowerCase();
    const item = attr.limiters.find(l => (l.instanceId && l.instanceId.toLowerCase() === lower) || (l.id && l.id.toLowerCase() === lower) || (l.name && l.name.toLowerCase() === lower));
    if (!item) return false;
    item.description = typeof description === "string" ? description.trim() : "";
    const wpn = this.weapons.find(w => w.id === attrId || w.id === attr.id || w.id === attr.weaponId);
    if (wpn) {
      wpn.limiters = JSON.parse(JSON.stringify(attr.limiters));
    }
    this.updatedAt = new Date().toISOString();
    return true;
  }

  /**
   * Container Sub-Trait Management
   */
  getContainerAttribute(containerAttrId) {
    if (!containerAttrId || !Array.isArray(this.attributes)) return undefined;

    const findInList = (list) => {
      if (!Array.isArray(list)) return null;
      for (const a of list) {
        if (!a) continue;
        const isMatch = a.id === containerAttrId && (
          a.isContainer || 
          ['item', 'companion', 'alternate_form', 'minions', 'chassis'].some(c => 
            a.id === c || 
            (typeof a.id === 'string' && a.id.startsWith(c + '_')) || 
            a.attributeId === c || 
            a.containerType === c || 
            (c === 'alternate_form' && a.containerType === 'alternate')
          )
        );
        if (isMatch) return a;
        if (a.containerTraits && Array.isArray(a.containerTraits.attributes)) {
          const nested = findInList(a.containerTraits.attributes);
          if (nested) return nested;
        }
      }
      return null;
    };

    const attr = findInList(this.attributes);
    if (attr) {
      if (!attr.isContainer) attr.isContainer = true;
      if (!attr.containerTraits) {
        attr.containerTraits = { attributes: [], skillGroups: [], skills: [], defects: [], weapons: [] };
      } else {
        if (!Array.isArray(attr.containerTraits.attributes)) attr.containerTraits.attributes = [];
        if (!Array.isArray(attr.containerTraits.skillGroups)) attr.containerTraits.skillGroups = [];
        if (!Array.isArray(attr.containerTraits.skills)) attr.containerTraits.skills = [];
        if (!Array.isArray(attr.containerTraits.defects)) attr.containerTraits.defects = [];
        if (!Array.isArray(attr.containerTraits.weapons)) attr.containerTraits.weapons = [];
      }
      if (!attr.containerType || attr.containerType === "alternate") {
        attr.containerType = (attr.id === "alternate_form" || (typeof attr.id === "string" && attr.id.startsWith("alternate_form_")) || attr.attributeId === "alternate_form")
          ? "alternate_form"
          : (attr.attributeId || (typeof attr.id === "string" ? attr.id.split('_')[0] : "container"));
      }
      if (!attr.attributeId) {
        attr.attributeId = attr.containerType;
      }
      if (!attr.containerStats) {
        attr.containerStats = { body: 0, mind: 0, soul: 0 };
      }
    }
    return attr || undefined;
  }

  addContainerTrait(containerAttrId, traitType, traitDef, levelOrRank = 1, customName = null, customDesc = null, specialization = "", subTrait = "", detail = "") {
    const container = this.getContainerAttribute(containerAttrId);
    if (!container || !traitDef) return false;

    if (!container.containerTraits) {
      container.containerTraits = { attributes: [], skillGroups: [], skills: [], defects: [], weapons: [] };
    }

    let traitId = traitDef.id || (`trait_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`);

    if (traitType === "attributes") {
      const defLookup = typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.getAttributeDef ? BESM4E_RULES.getAttributeDef(traitDef.id) : null;
      const allowsMulti = traitDef.allowMultiple || (defLookup && defLookup.allowMultiple) || (defLookup && defLookup.subTraits && defLookup.subTraits.length > 0) || (defLookup && !!defLookup.detailLabel);

      if (allowsMulti && container.containerTraits.attributes.some(a => a.id === traitId)) {
        const baseId = (traitDef.id || "attr").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '');
        traitId = `${baseId}_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
      }

      const existing = container.containerTraits.attributes.find(a => a.id === traitId);
      if (existing) {
        existing.level = Math.min(traitDef.maxLevel || 10, existing.level + 1);
        const wpn = (container.containerTraits.weapons || []).find(w => w.id === traitId || w.id === existing.weaponId);
        if (wpn) {
          wpn.level = existing.level;
        }
      } else {
        const baseCaId = (traitDef.attributeId || traitDef.id || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
        const isCaCont = traitDef.isContainer || 
          ['item', 'companion', 'alternate_form', 'minions', 'chassis'].some(c => baseCaId.startsWith(c) || traitDef.containerType === c);
        const isCaCatalog = isCaCont || (defLookup !== null) || (BESM4E_RULES.attributes && BESM4E_RULES.attributes.some(a => a.id === baseCaId || a.id === traitDef.id || a.id === traitDef.attributeId));
        const isCaCustom = !isCaCatalog && (traitDef.isCustom || (typeof traitDef.id === "string" && traitDef.id.startsWith("custom_")) || (typeof traitDef.attributeId === "string" && traitDef.attributeId.startsWith("custom_")));

        const chosenSubTrait = subTrait || traitDef.subTrait || (defLookup && defLookup.subTraits ? defLookup.subTraits[0] : "");
        let chosenDetail = isCaCustom ? "" : (detail || traitDef.detail || "");
        let caName = customName || traitDef.name || "Contained Attribute";
        let effectiveCustomDesc = customDesc || traitDef.customDesc || traitDef.description || (defLookup ? defLookup.description : "");
        if (isCaCustom) {
          if (traitDef.detail && !effectiveCustomDesc) {
            effectiveCustomDesc = traitDef.detail;
          }
        } else if (!chosenDetail && defLookup && defLookup.id !== "weapon" && defLookup.detailLabel && caName && caName.includes("(") && caName.includes(")")) {
          const parenMatch = caName.match(/^([^(]+)\s*\(([^)]+)\)$/);
          if (parenMatch && parenMatch[1].trim().toLowerCase() === defLookup.name.toLowerCase()) {
            caName = defLookup.name;
            chosenDetail = parenMatch[2].trim();
          }
        }
        if (!isCaCont && baseCaId !== "weapon" && caName) {
          if (effectiveCustomDesc && caName.endsWith(` [${effectiveCustomDesc}]`)) {
            caName = caName.slice(0, -(` [${effectiveCustomDesc}]`.length)).trim();
          } else if (effectiveCustomDesc && caName.endsWith(` (${effectiveCustomDesc})`)) {
            caName = caName.slice(0, -(` (${effectiveCustomDesc})`.length)).trim();
          }
          if (chosenDetail && caName.endsWith(` [${chosenDetail}]`)) {
            caName = caName.slice(0, -(` [${chosenDetail}]`.length)).trim();
          } else if (chosenDetail && caName.endsWith(` (${chosenDetail})`)) {
            caName = caName.slice(0, -(` (${chosenDetail})`.length)).trim();
          }
        }
        const caObj = {
          id: traitId,
          attributeId: defLookup ? defLookup.id : traitDef.id,
          name: caName,
          category: traitDef.category || (defLookup ? defLookup.category : "supernatural"),
          level: Math.min(traitDef.maxLevel || 10, traitDef.level !== undefined ? traitDef.level : levelOrRank),
          costPerLevel: traitDef.costPerLevel !== undefined ? traitDef.costPerLevel : (defLookup ? defLookup.costPerLevel : 2),
          subTrait: chosenSubTrait,
          detail: chosenDetail,
          customDesc: effectiveCustomDesc,
          isCustom: isCaCustom
        };

        const isCont = traitDef.isContainer || 
                       ['item', 'companion', 'alternate_form', 'minions', 'chassis'].some(c => 
                         caObj.attributeId === c || 
                         caObj.id === c || 
                         (typeof caObj.id === "string" && caObj.id.startsWith(c + '_')) ||
                         traitDef.containerType === c
                       );
        if (isCont) {
          caObj.isContainer = true;
          caObj.containerType = (caObj.attributeId === "alternate_form" || caObj.id === "alternate_form" || (typeof caObj.id === "string" && caObj.id.startsWith("alternate_form_")))
            ? "alternate_form"
            : (traitDef.containerType || caObj.attributeId || (typeof caObj.id === "string" ? caObj.id.split('_')[0] : "container"));
          caObj.containerStats = traitDef.containerStats ? JSON.parse(JSON.stringify(traitDef.containerStats)) : { body: 0, mind: 0, soul: 0 };
          caObj.containerTraits = traitDef.containerTraits ? JSON.parse(JSON.stringify(traitDef.containerTraits)) : { attributes: [], skillGroups: [], skills: [], defects: [], weapons: [] };
          if (!Array.isArray(caObj.containerTraits.attributes)) caObj.containerTraits.attributes = [];
          if (!Array.isArray(caObj.containerTraits.skillGroups)) caObj.containerTraits.skillGroups = [];
          if (!Array.isArray(caObj.containerTraits.skills)) caObj.containerTraits.skills = [];
          if (!Array.isArray(caObj.containerTraits.defects)) caObj.containerTraits.defects = [];
          if (!Array.isArray(caObj.containerTraits.weapons)) caObj.containerTraits.weapons = [];
        }

        container.containerTraits.attributes.push(caObj);

        if (caObj.attributeId === "weapon" || caObj.id === "weapon" || (typeof caObj.id === "string" && caObj.id.startsWith("weapon_"))) {
          caObj.weaponId = caObj.id;
          caObj.isWeaponAttr = true;
          caObj.acceptsModifiers = true;
          caObj.modifierType = "weapon";
          if (!container.containerTraits.weapons) container.containerTraits.weapons = [];
          if (!container.containerTraits.weapons.some(w => w.id === traitId)) {
            const wpnName = chosenDetail || (customName ? customName.replace(/^Weapon\s*\((.*)\)$/, '$1') : "Contained Attack");
            container.containerTraits.weapons.push({
              id: traitId,
              name: wpnName,
              level: caObj.level,
              range: "25m",
              attackType: "ranged",
              enhancements: "None",
              limiters: "None",
              notes: customDesc || ""
            });
          }
        }
      }
    } else if (traitType === "skillGroups") {
      const existing = container.containerTraits.skillGroups.find(s => s.id === traitId);
      if (existing) {
        existing.level = Math.min(traitDef.maxLevel || 6, existing.level + 1);
      } else {
        const defLookup = typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.getSkillGroupDef ? BESM4E_RULES.getSkillGroupDef(traitDef.id) : null;
        container.containerTraits.skillGroups.push({
          id: traitId,
          name: customName || traitDef.name || "Contained Skill Group",
          tier: traitDef.tier || "field",
          level: Math.min(traitDef.maxLevel || 6, levelOrRank),
          costPerLevel: traitDef.costPerLevel || 2,
          customDesc: customDesc || traitDef.description || (defLookup ? defLookup.description : "")
        });
      }
    } else if (traitType === "skills" || traitType === "skill") {
      if (!Array.isArray(container.containerTraits.skills)) {
        container.containerTraits.skills = [];
      }
      const defLookup = typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.getSkillDef ? BESM4E_RULES.getSkillDef(traitDef.id || traitDef.skillId) : null;
      const allowsMulti = (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.isSkillRepeatable)
        ? BESM4E_RULES.isSkillRepeatable(defLookup || traitDef)
        : Boolean(traitDef.allowMultiple || (defLookup && defLookup.allowMultiple));

      let sId = traitId;
      if (allowsMulti && container.containerTraits.skills.some(s => s.id === sId || s.skillId === (defLookup ? defLookup.id : traitDef.id))) {
        const existingMatch = container.containerTraits.skills.find(s => 
          (s.id === sId || s.skillId === (defLookup ? defLookup.id : traitDef.id)) && 
          ((!s.specialization && !specialization) || (specialization && s.specialization === specialization))
        );
        if (existingMatch) {
          existingMatch.level = Math.min(traitDef.maxLevel || 6, existingMatch.level + 1);
          if (specialization && !existingMatch.specialization) existingMatch.specialization = specialization;
          this.updatedAt = new Date().toISOString();
          return true;
        }
        const baseId = (defLookup ? defLookup.id : traitDef.id).replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '');
        sId = `${baseId}_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
      } else {
        const existing = container.containerTraits.skills.find(s => s.id === sId || s.skillId === (defLookup ? defLookup.id : traitDef.id));
        if (existing) {
          // Single-instance skills cannot be incremented by adding them again to a container.
          // Only increase single-instance skills by using steppers in their skill records.
          if (specialization && !existing.specialization) existing.specialization = specialization;
          this.updatedAt = new Date().toISOString();
          return false;
        }
      }

      container.containerTraits.skills.push({
        id: sId,
        skillId: defLookup ? defLookup.id : (traitDef.skillId || traitDef.id),
        name: customName || traitDef.name || "Contained Skill",
        stat: traitDef.stat || (defLookup ? defLookup.stat : "Mind"),
        groupId: traitDef.groupId || (defLookup ? defLookup.groupId : ""),
        groupName: traitDef.groupName || (defLookup ? defLookup.groupName : ""),
        level: Math.min(traitDef.maxLevel || 6, Math.max(1, levelOrRank)),
        costPerLevel: traitDef.costPerLevel !== undefined ? traitDef.costPerLevel : 1, // 1 CP / Level in BESM 4E
        specialization: specialization || traitDef.specialization || "",
        customDesc: customDesc || traitDef.description || (defLookup ? defLookup.description : "")
      });
    } else if (traitType === "defects") {
      const defLookup = typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.getDefectDef ? BESM4E_RULES.getDefectDef(traitDef.id) : null;
      const allowsMulti = traitDef.allowMultiple || (defLookup && defLookup.allowMultiple) || (defLookup && !!defLookup.detailLabel);

      if (allowsMulti && container.containerTraits.defects.some(d => d.id === traitId)) {
        const baseId = (traitDef.id || "def").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '');
        traitId = `${baseId}_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
      }

      const existing = container.containerTraits.defects.find(d => d.id === traitId);
      if (existing) {
        existing.rank = Math.min(traitDef.maxRank || 3, existing.rank + 1);
      } else {
        const baseDefId = (traitDef.defectId || traitDef.id || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
        const isCatalogDef = (defLookup !== null) || (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.defects && BESM4E_RULES.defects.some(d => d.id === baseDefId || d.id === traitDef.id || d.id === traitDef.defectId));
        const isCustomDef = !isCatalogDef && (traitDef.isCustom || (typeof traitDef.id === "string" && traitDef.id.startsWith("custom_")) || (typeof traitDef.defectId === "string" && traitDef.defectId.startsWith("custom_")));
        let chosenDetail = isCustomDef ? "" : (detail || traitDef.detail || "");
        let dName = customName || traitDef.name || "Contained Defect";
        let effectiveCustomDesc = customDesc || traitDef.customDesc || traitDef.description || (defLookup ? defLookup.description : "");
        if (isCustomDef && (detail || traitDef.detail) && !effectiveCustomDesc) {
          effectiveCustomDesc = detail || traitDef.detail;
        }
        if (defLookup && dName && dName.includes("(") && dName.includes(")")) {
          const parenMatch = dName.match(/^([^(]+)\s*\(([^)]+)\)$/);
          if (parenMatch) {
            const prefix = parenMatch[1].trim();
            const inner = parenMatch[2].trim();
            if (prefix.toLowerCase() === defLookup.name.toLowerCase() && dName.toLowerCase() !== defLookup.name.toLowerCase()) {
              dName = defLookup.name;
              if (!chosenDetail) chosenDetail = inner;
            } else if (defLookup.id === "ism" && prefix.toLowerCase() === "ism" && dName.toLowerCase() !== defLookup.name.toLowerCase()) {
              dName = defLookup.name;
              if (!chosenDetail) chosenDetail = inner.replace(/^Prejudice\s*[—\-:]\s*/i, "").trim();
            }
          }
        }
        if (dName) {
          if (effectiveCustomDesc && dName.endsWith(` [${effectiveCustomDesc}]`)) {
            dName = dName.slice(0, -(` [${effectiveCustomDesc}]`.length)).trim();
          } else if (effectiveCustomDesc && dName.endsWith(` (${effectiveCustomDesc})`)) {
            dName = dName.slice(0, -(` (${effectiveCustomDesc})`.length)).trim();
          }
          if (chosenDetail && dName.endsWith(` [${chosenDetail}]`)) {
            dName = dName.slice(0, -(` [${chosenDetail}]`.length)).trim();
          } else if (chosenDetail && dName.endsWith(` (${chosenDetail})`)) {
            dName = dName.slice(0, -(` (${chosenDetail})`.length)).trim();
          }
        }
        container.containerTraits.defects.push({
          id: traitId,
          defectId: defLookup ? defLookup.id : traitDef.id,
          name: dName,
          category: traitDef.category || (defLookup ? defLookup.category : "lesser"),
          rank: Math.min(traitDef.maxRank || 3, levelOrRank),
          refundPerRank: traitDef.refundPerRank || (defLookup ? defLookup.refundPerRank : 1),
          detail: chosenDetail,
          customDesc: effectiveCustomDesc,
          isCustom: isCustomDef
        });
        container.containerTraits.defects.sort(compareTraitsAlphabetically);
      }
    } else if (traitType === "weapons") {
      container.containerTraits.weapons.push({
        id: "wpn_" + Date.now() + "_" + Math.random().toString(36).substr(2, 4),
        name: customName || traitDef.name || "Contained Attack",
        level: parseInt(traitDef.level, 10) || 1,
        range: traitDef.range || "Melee",
        enhancements: traitDef.enhancements || "None",
        limiters: traitDef.limiters || "None",
        notes: customDesc || traitDef.notes || ""
      });
    }

    this.updatedAt = new Date().toISOString();
    return true;
  }

  updateContainerTraitLevel(containerAttrId, traitType, traitId, deltaOrNewLevel) {
    const container = this.getContainerAttribute(containerAttrId);
    if (!container || !container.containerTraits || !Array.isArray(container.containerTraits[traitType])) return false;

    const list = container.containerTraits[traitType];
    const item = list.find(t => t.id === traitId);
    if (!item) return false;

    const isDefect = traitType === "defects";
    const currentVal = isDefect ? item.rank : item.level;
    const newVal = typeof deltaOrNewLevel === "number" && Math.abs(deltaOrNewLevel) <= 1 
      ? currentVal + deltaOrNewLevel 
      : deltaOrNewLevel;

    if (newVal <= 0) {
      if (traitType === "attributes") {
        // Don't allow an attribute's rank to be reduced to zero. Require manual deletion.
        return false;
      }
      container.containerTraits[traitType] = list.filter(t => t.id !== traitId);
      if (traitType === "attributes" && Array.isArray(container.containerTraits.weapons)) {
        const weaponId = item ? (item.weaponId || item.id) : traitId;
        container.containerTraits.weapons = container.containerTraits.weapons.filter(w => w.id !== weaponId && w.id !== traitId);
      }
    } else {
      if (isDefect) {
        item.rank = Math.min(3, newVal);
      } else if (traitType === "skills" || traitType === "skillGroups") {
        item.level = Math.min(6, newVal);
      } else {
        item.level = Math.min(10, newVal);
        if (traitType === "attributes" && Array.isArray(container.containerTraits.weapons)) {
          const wpn = container.containerTraits.weapons.find(w => w.id === traitId || (item.weaponId && w.id === item.weaponId));
          if (wpn) {
            wpn.level = item.level;
          }
        }
      }
    }
    this.updatedAt = new Date().toISOString();
    return true;
  }

  updateContainerTraitSubTrait(containerAttrId, traitId, subTrait) {
    const container = this.getContainerAttribute(containerAttrId);
    if (!container || !container.containerTraits || !Array.isArray(container.containerTraits.attributes)) return false;
    const item = container.containerTraits.attributes.find(a => a.id === traitId);
    if (item) {
      item.subTrait = subTrait || "";
      this.updatedAt = new Date().toISOString();
      return true;
    }
    return false;
  }

  updateContainerTraitDetail(containerAttrId, traitType, traitId, detail) {
    const container = this.getContainerAttribute(containerAttrId);
    if (!container || !container.containerTraits || !Array.isArray(container.containerTraits[traitType])) return false;
    const item = container.containerTraits[traitType].find(t => t.id === traitId);
    if (item) {
      item.detail = detail || "";
      container.containerTraits[traitType].sort(compareTraitsAlphabetically);
      this.updatedAt = new Date().toISOString();
      return true;
    }
    return false;
  }

  updateContainerTraitDescription(containerAttrId, traitType, traitId, customDesc) {
    const container = this.getContainerAttribute(containerAttrId);
    if (!container || !container.containerTraits || !Array.isArray(container.containerTraits[traitType])) return false;
    const item = container.containerTraits[traitType].find(t => t.id === traitId);
    if (item) {
      item.customDesc = typeof customDesc === "string" ? customDesc : "";
      if (traitType === "weapons") {
        item.notes = item.customDesc;
      }
      this.updatedAt = new Date().toISOString();
      return true;
    }
    return false;
  }

  updateSkillSpecialization(skillId, specialization) {
    const item = this.skills.find(s => s.id === skillId);
    if (item) {
      item.specialization = specialization || "";
      this.updatedAt = new Date().toISOString();
      return true;
    }
    return false;
  }

  updateContainerSkillSpecialization(containerAttrId, skillId, specialization) {
    const container = this.getContainerAttribute(containerAttrId);
    if (!container || !container.containerTraits || !Array.isArray(container.containerTraits.skills)) return false;
    const item = container.containerTraits.skills.find(s => s.id === skillId);
    if (item) {
      item.specialization = specialization || "";
      this.updatedAt = new Date().toISOString();
      return true;
    }
    return false;
  }

  removeContainerTrait(containerAttrId, traitType, traitId) {
    const container = this.getContainerAttribute(containerAttrId);
    if (!container || !container.containerTraits || !Array.isArray(container.containerTraits[traitType])) return false;
    const item = container.containerTraits[traitType].find(t => t.id === traitId);
    container.containerTraits[traitType] = container.containerTraits[traitType].filter(t => t.id !== traitId);
    if (traitType === "attributes" && Array.isArray(container.containerTraits.weapons)) {
      const weaponId = item ? (item.weaponId || item.id) : traitId;
      container.containerTraits.weapons = container.containerTraits.weapons.filter(w => w.id !== weaponId && w.id !== traitId);
    }
    this.updatedAt = new Date().toISOString();
    return true;
  }

  addContainerTraitEnhancement(containerAttrId, traitType, traitId, enhIdOrName, rank = 1, description = "") {
    const container = this.getContainerAttribute(containerAttrId);
    if (!container || !container.containerTraits || !Array.isArray(container.containerTraits[traitType])) return false;
    const trait = container.containerTraits[traitType].find(t => t.id === traitId);
    if (!trait) return false;

    const baseId = traitType === "weapons" ? "weapon" : (trait.attributeId || trait.id || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
    const legalList = typeof BESM4E_RULES !== "undefined" ? BESM4E_RULES.getLegalEnhancementsForAttribute(baseId) : [];
    if (legalList.length === 0) return false;

    const lower = (typeof enhIdOrName === "string" ? enhIdOrName : (enhIdOrName.id || enhIdOrName.name || "")).toLowerCase();
    const def = legalList.find(e => e.id.toLowerCase() === lower || e.name.toLowerCase() === lower);
    if (!def) return false;

    if (!Array.isArray(trait.enhancements)) {
      trait.enhancements = typeof trait.enhancements === "string" && trait.enhancements !== "None"
        ? (BESM4E_RULES.calculateWeaponCost ? BESM4E_RULES.calculateWeaponCost(trait).enhancements : [])
        : [];
    }

    const rk = typeof enhIdOrName === "object" && enhIdOrName.rank ? Math.max(1, parseInt(enhIdOrName.rank, 10)) : Math.max(1, parseInt(rank, 10) || 1);
    const desc = (typeof enhIdOrName === "object" && (enhIdOrName.description || enhIdOrName.detail || enhIdOrName.customDesc)) || description || "";
    const isUnique = def.id === "unique_enhancement";

    if (isUnique) {
      const instanceId = (typeof enhIdOrName === "object" && enhIdOrName.instanceId) || `unique_enhancement_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
      trait.enhancements.push({
        id: def.id,
        instanceId: instanceId,
        name: def.name,
        rank: Math.min(def.maxRank || 5, rk),
        maxRank: def.maxRank || 5,
        costPerRank: def.costPerRank || 1,
        description: desc
      });
    } else {
      const existing = trait.enhancements.find(e => (e.id && e.id.toLowerCase() === def.id.toLowerCase()) || (e.name && e.name.toLowerCase() === def.name.toLowerCase()));
      if (existing) {
        existing.rank = Math.min(def.maxRank || 5, existing.rank + rk);
        existing.maxRank = def.maxRank || 5;
      } else {
        const enhObj = {
          id: def.id,
          name: def.name,
          rank: Math.min(def.maxRank || 5, rk),
          maxRank: def.maxRank || 5,
          costPerRank: def.costPerRank || 1
        };
        if (desc) enhObj.description = desc;
        trait.enhancements.push(enhObj);
      }
    }

    this.updatedAt = new Date().toISOString();
    return true;
  }

  removeContainerTraitEnhancement(containerAttrId, traitType, traitId, enhIdOrName) {
    const container = this.getContainerAttribute(containerAttrId);
    if (!container || !container.containerTraits || !Array.isArray(container.containerTraits[traitType])) return false;
    const trait = container.containerTraits[traitType].find(t => t.id === traitId);
    if (!trait || !Array.isArray(trait.enhancements)) return false;
    const lower = (enhIdOrName || "").toLowerCase();
    trait.enhancements = trait.enhancements.filter(e => {
      if (e.instanceId && e.instanceId.toLowerCase() === lower) return false;
      if (!e.instanceId && ((e.id && e.id.toLowerCase() === lower) || (e.name && e.name.toLowerCase() === lower))) return false;
      if (e.id && e.id.toLowerCase() === lower && trait.enhancements.filter(x => (x.id || "").toLowerCase() === lower).length === 1) return false;
      return true;
    });
    this.updatedAt = new Date().toISOString();
    return true;
  }

  updateContainerTraitEnhancementRank(containerAttrId, traitType, traitId, enhIdOrName, deltaOrNewRank, isDelta = false) {
    const container = this.getContainerAttribute(containerAttrId);
    if (!container || !container.containerTraits || !Array.isArray(container.containerTraits[traitType])) return false;
    const trait = container.containerTraits[traitType].find(t => t.id === traitId);
    if (!trait || !Array.isArray(trait.enhancements)) return false;
    const lower = (enhIdOrName || "").toLowerCase();
    const item = trait.enhancements.find(e => (e.instanceId && e.instanceId.toLowerCase() === lower) || (e.id && e.id.toLowerCase() === lower) || (e.name && e.name.toLowerCase() === lower));
    if (!item) return false;

    let newVal;
    if (isDelta || deltaOrNewRank === -1 || (typeof deltaOrNewRank === "string" && (deltaOrNewRank.startsWith("+") || deltaOrNewRank.startsWith("-")))) {
      newVal = item.rank + parseInt(deltaOrNewRank, 10);
    } else {
      newVal = parseInt(deltaOrNewRank, 10);
    }

    if (isNaN(newVal) || newVal <= 0) {
      return this.removeContainerTraitEnhancement(containerAttrId, traitType, traitId, item.instanceId || enhIdOrName);
    } else {
      const baseId = traitType === "weapons" ? "weapon" : (trait.attributeId || trait.id || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
      const def = (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.getModifierDef)
        ? BESM4E_RULES.getModifierDef(baseId, "enhancement", item.id || item.name || enhIdOrName)
        : null;
      const maxRank = (def && def.maxRank) || item.maxRank || 5;
      item.rank = Math.min(maxRank, newVal);
      item.maxRank = maxRank;
      this.updatedAt = new Date().toISOString();
      return true;
    }
  }

  updateContainerTraitEnhancementDescription(containerAttrId, traitType, traitId, enhIdOrName, description) {
    const container = this.getContainerAttribute(containerAttrId);
    if (!container || !container.containerTraits || !Array.isArray(container.containerTraits[traitType])) return false;
    const trait = container.containerTraits[traitType].find(t => t.id === traitId);
    if (!trait || !Array.isArray(trait.enhancements)) return false;
    const lower = (enhIdOrName || "").toLowerCase();
    const item = trait.enhancements.find(e => (e.instanceId && e.instanceId.toLowerCase() === lower) || (e.id && e.id.toLowerCase() === lower) || (e.name && e.name.toLowerCase() === lower));
    if (!item) return false;
    item.description = typeof description === "string" ? description.trim() : "";
    this.updatedAt = new Date().toISOString();
    return true;
  }

  addContainerTraitLimiter(containerAttrId, traitType, traitId, limIdOrName, rank = 1, description = "") {
    const container = this.getContainerAttribute(containerAttrId);
    if (!container || !container.containerTraits || !Array.isArray(container.containerTraits[traitType])) return false;
    const trait = container.containerTraits[traitType].find(t => t.id === traitId);
    if (!trait) return false;

    const baseId = traitType === "weapons" ? "weapon" : (trait.attributeId || trait.id || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
    const legalList = typeof BESM4E_RULES !== "undefined" ? BESM4E_RULES.getLegalLimitersForAttribute(baseId) : [];
    if (legalList.length === 0) return false;

    const lower = (typeof limIdOrName === "string" ? limIdOrName : (limIdOrName.id || limIdOrName.name || "")).toLowerCase();
    const def = legalList.find(l => l.id.toLowerCase() === lower || l.name.toLowerCase() === lower);
    if (!def) return false;

    if (!Array.isArray(trait.limiters)) {
      trait.limiters = typeof trait.limiters === "string" && trait.limiters !== "None"
        ? (BESM4E_RULES.calculateWeaponCost ? BESM4E_RULES.calculateWeaponCost(trait).limiters : [])
        : [];
    }

    const rk = typeof limIdOrName === "object" && limIdOrName.rank ? Math.max(1, parseInt(limIdOrName.rank, 10)) : Math.max(1, parseInt(rank, 10) || 1);
    const desc = (typeof limIdOrName === "object" && (limIdOrName.description || limIdOrName.detail || limIdOrName.customDesc)) || description || "";
    const isUnique = def.id === "unique_limiter";

    if (isUnique) {
      const instanceId = (typeof limIdOrName === "object" && limIdOrName.instanceId) || `unique_limiter_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
      trait.limiters.push({
        id: def.id,
        instanceId: instanceId,
        name: def.name,
        rank: Math.min(def.maxRank || 5, rk),
        maxRank: def.maxRank || 5,
        refundPerRank: def.refundPerRank || 1,
        description: desc
      });
    } else {
      const existing = trait.limiters.find(l => (l.id && l.id.toLowerCase() === def.id.toLowerCase()) || (l.name && l.name.toLowerCase() === def.name.toLowerCase()));
      if (existing) {
        existing.rank = Math.min(def.maxRank || 5, existing.rank + rk);
        existing.maxRank = def.maxRank || 5;
      } else {
        const limObj = {
          id: def.id,
          name: def.name,
          rank: Math.min(def.maxRank || 5, rk),
          maxRank: def.maxRank || 5,
          refundPerRank: def.refundPerRank || 1
        };
        if (desc) limObj.description = desc;
        trait.limiters.push(limObj);
      }
    }

    this.updatedAt = new Date().toISOString();
    return true;
  }

  removeContainerTraitLimiter(containerAttrId, traitType, traitId, limIdOrName) {
    const container = this.getContainerAttribute(containerAttrId);
    if (!container || !container.containerTraits || !Array.isArray(container.containerTraits[traitType])) return false;
    const trait = container.containerTraits[traitType].find(t => t.id === traitId);
    if (!trait || !Array.isArray(trait.limiters)) return false;
    const lower = (limIdOrName || "").toLowerCase();
    trait.limiters = trait.limiters.filter(l => {
      if (l.instanceId && l.instanceId.toLowerCase() === lower) return false;
      if (!l.instanceId && ((l.id && l.id.toLowerCase() === lower) || (l.name && l.name.toLowerCase() === lower))) return false;
      if (l.id && l.id.toLowerCase() === lower && trait.limiters.filter(x => (x.id || "").toLowerCase() === lower).length === 1) return false;
      return true;
    });
    this.updatedAt = new Date().toISOString();
    return true;
  }

  updateContainerTraitLimiterRank(containerAttrId, traitType, traitId, limIdOrName, deltaOrNewRank, isDelta = false) {
    const container = this.getContainerAttribute(containerAttrId);
    if (!container || !container.containerTraits || !Array.isArray(container.containerTraits[traitType])) return false;
    const trait = container.containerTraits[traitType].find(t => t.id === traitId);
    if (!trait || !Array.isArray(trait.limiters)) return false;
    const lower = (limIdOrName || "").toLowerCase();
    const item = trait.limiters.find(l => (l.instanceId && l.instanceId.toLowerCase() === lower) || (l.id && l.id.toLowerCase() === lower) || (l.name && l.name.toLowerCase() === lower));
    if (!item) return false;

    let newVal;
    if (isDelta || deltaOrNewRank === -1 || (typeof deltaOrNewRank === "string" && (deltaOrNewRank.startsWith("+") || deltaOrNewRank.startsWith("-")))) {
      newVal = item.rank + parseInt(deltaOrNewRank, 10);
    } else {
      newVal = parseInt(deltaOrNewRank, 10);
    }

    if (isNaN(newVal) || newVal <= 0) {
      return this.removeContainerTraitLimiter(containerAttrId, traitType, traitId, item.instanceId || limIdOrName);
    } else {
      const baseId = traitType === "weapons" ? "weapon" : (trait.attributeId || trait.id || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
      const def = (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.getModifierDef)
        ? BESM4E_RULES.getModifierDef(baseId, "limiter", item.id || item.name || limIdOrName)
        : null;
      const maxRank = (def && def.maxRank) || item.maxRank || 5;
      item.rank = Math.min(maxRank, newVal);
      item.maxRank = maxRank;
      this.updatedAt = new Date().toISOString();
      return true;
    }
  }

  updateContainerTraitLimiterDescription(containerAttrId, traitType, traitId, limIdOrName, description) {
    const container = this.getContainerAttribute(containerAttrId);
    if (!container || !container.containerTraits || !Array.isArray(container.containerTraits[traitType])) return false;
    const trait = container.containerTraits[traitType].find(t => t.id === traitId);
    if (!trait || !Array.isArray(trait.limiters)) return false;
    const lower = (limIdOrName || "").toLowerCase();
    const item = trait.limiters.find(l => (l.instanceId && l.instanceId.toLowerCase() === lower) || (l.id && l.id.toLowerCase() === lower) || (l.name && l.name.toLowerCase() === lower));
    if (!item) return false;
    item.description = typeof description === "string" ? description.trim() : "";
    this.updatedAt = new Date().toISOString();
    return true;
  }

  setContainerStat(containerAttrId, statName, value) {
    const container = this.getContainerAttribute(containerAttrId);
    if (!container) return false;
    if (!container.containerStats) {
      container.containerStats = { body: 0, mind: 0, soul: 0 };
    }
    if (["body", "mind", "soul"].includes(statName)) {
      container.containerStats[statName] = Math.max(0, Math.min(30, parseInt(value, 10) || 0));
      this.updatedAt = new Date().toISOString();
      return true;
    }
    return false;
  }

  getContainerDerived(attrOrId) {
    let attr = attrOrId;
    if (typeof attrOrId === "string") {
      attr = this.getContainerAttribute(attrOrId);
    }
    if (!attr) return null;
    const stats = attr.containerStats || { body: 0, mind: 0, soul: 0 };
    const traits = attr.containerTraits || {};
    const subAttrs = traits.attributes || [];

    const subDefects = traits.defects || [];

    const baseCV = Math.floor((stats.body + stats.mind + stats.soul) / 3);
    let acv = baseCV;
    let dcv = baseCV;

    const atkM = subAttrs.find(a => a.id === "attack_mastery" || a.attributeId === "attack_mastery");
    if (atkM) acv += (atkM.level || 0);

    const defM = subAttrs.find(a => a.id === "defence_mastery" || a.attributeId === "defence_mastery");
    if (defM) dcv += (defM.level || 0);

    let hp = (stats.body + stats.soul) * 5;
    const tough = subAttrs.find(a => a.id === "tough" || a.attributeId === "tough");
    if (tough) hp += (tough.level || 0) * 10;
    const fragile = subDefects.find(d => d.id === "fragile" || d.defectId === "fragile");
    if (fragile) hp -= (fragile.rank || 0) * 5;

    let ep = (stats.mind + stats.soul) * 5;
    const energised = subAttrs.find(a => a.id === "energised" || a.attributeId === "energised");
    if (energised) ep += (energised.level || 0) * 10;

    let dm = 5;
    const massive = subAttrs.find(a => a.id === "massive_damage" || a.attributeId === "massive_damage");
    if (massive) dm += (massive.level || 0);

    let superstr = 0;
    const sstr = subAttrs.find(a => a.id === "superstrength" || a.attributeId === "superstrength");
    if (sstr) superstr = (sstr.level || 0);
    const meleeDm = dm + superstr;

    let ar = 0;
    const arm = subAttrs.find(a => a.id === "armour" || a.attributeId === "armour");
    if (arm) ar += (arm.level || 0) * 5;
    const ff = subAttrs.find(a => a.id === "force_field" || a.attributeId === "force_field");
    if (ff) ar += (ff.level || 0) * 10;

    const hasHealthBase = (stats.body > 0 || stats.soul > 0 || tough);
    const maxHp = hasHealthBase ? Math.max(hp, 1) : 0;
    const hasEnergyBase = (stats.mind > 0 || stats.soul > 0 || energised);
    const maxEp = hasEnergyBase ? Math.max(ep, 1) : 0;

    return {
      baseCV,
      acv,
      dcv,
      hp: maxHp,
      ep: maxEp,
      maxHealth: maxHp,
      maxEnergy: maxEp,
      dm,
      meleeDm,
      damageMultiplier: dm,
      ar,
      armorRating: ar
    };
  }

  /**
   * Returns all weapons (direct character weapons + weapons in container attributes)
   */
  getAllWeapons() {
    const list = [...this.weapons];
    const gatherContainerWeapons = (attr) => {
      if (attr.isContainer && attr.containerTraits?.weapons) {
        attr.containerTraits.weapons.forEach(w => {
          list.push({
            ...w,
            containerId: attr.id,
            containerName: attr.name,
            displayName: `${w.name} [From ${attr.name}]`
          });
        });
      }
      if (attr.isContainer && attr.containerTraits?.attributes) {
        attr.containerTraits.attributes.forEach(ca => {
          if (ca.isContainer) {
            gatherContainerWeapons(ca);
          }
        });
      }
    };
    this.attributes.forEach(attr => gatherContainerWeapons(attr));
    return list;
  }

  /**
   * Skill Groups Management (BESM 4E p. 120-122)
   */
  addSkillGroup(skillDef, level = 1) {
    const targetLevel = skillDef.level !== undefined ? skillDef.level : level;
    const existing = this.skillGroups.find(s => s.id === skillDef.id);
    if (existing) {
      const inc = (skillDef.level !== undefined && level === 1) ? skillDef.level : (level || 1);
      existing.level = Math.min(skillDef.maxLevel || 6, existing.level + inc);
    } else {
      this.skillGroups.push({
        id: skillDef.id,
        name: skillDef.name,
        tier: skillDef.tier || "field",
        level: Math.min(skillDef.maxLevel || 6, targetLevel),
        costPerLevel: skillDef.costPerLevel || 2,
        isCustom: !BESM4E_RULES.skillGroups.some(s => s.id === skillDef.id)
      });
    }
    this.updatedAt = new Date().toISOString();
  }

  updateSkillGroupLevel(skillId, newLevel) {
    const item = this.skillGroups.find(s => s.id === skillId);
    if (item) {
      if (newLevel <= 0) {
        this.removeSkillGroup(skillId);
      } else {
        item.level = newLevel;
        this.updatedAt = new Date().toISOString();
      }
    }
  }

  removeSkillGroup(skillId) {
    this.skillGroups = this.skillGroups.filter(s => s.id !== skillId);
    this.updatedAt = new Date().toISOString();
  }

  /**
   * Individual Constituent Skills Management (BESM 4E p. 120-123)
   * 1 CP per Level (max level 6)
   */
  addSkill(skillDef, level = 1, specialization = "") {
    const targetLevel = skillDef.level !== undefined ? skillDef.level : level;
    const defLookup = typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.getSkillDef ? BESM4E_RULES.getSkillDef(skillDef.id || skillDef.skillId) : null;
    const allowsMulti = (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.isSkillRepeatable)
      ? BESM4E_RULES.isSkillRepeatable(defLookup || skillDef)
      : Boolean(skillDef.allowMultiple || (defLookup && defLookup.allowMultiple));

    let skillId = skillDef.id;
    if (allowsMulti && this.skills.some(s => s.id === skillId || s.skillId === (defLookup ? defLookup.id : skillDef.id))) {
      // Find matching instance with the SAME specialization, or an unspecialized instance to fill
      const existingMatch = this.skills.find(s => 
        (s.id === skillId || s.skillId === (defLookup ? defLookup.id : skillDef.id)) && 
        ((!s.specialization && !specialization) || (specialization && s.specialization === specialization))
      );
      if (existingMatch) {
        const inc = (skillDef.level !== undefined && level === 1) ? skillDef.level : (level || 1);
        existingMatch.level = Math.min(skillDef.maxLevel || 6, existingMatch.level + inc);
        if (specialization && !existingMatch.specialization) {
          existingMatch.specialization = specialization;
        }
        this.updatedAt = new Date().toISOString();
        return true;
      }
      // If the existing instance has a specialization and we're adding another, generate a unique ID
      const baseId = (defLookup ? defLookup.id : skillDef.id).replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '');
      skillId = `${baseId}_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
    } else {
      const existing = this.skills.find(s => s.id === skillId || s.skillId === (defLookup ? defLookup.id : skillDef.id));
      if (existing) {
        // Single-instance skills cannot be incremented by adding them again.
        // Only increase single-instance skills by using steppers in their skill records.
        if (specialization && !existing.specialization) {
          existing.specialization = specialization;
          this.updatedAt = new Date().toISOString();
        }
        return false;
      }
    }

    this.skills.push({
      id: skillId,
      skillId: defLookup ? defLookup.id : (skillDef.skillId || skillDef.id),
      name: skillDef.name,
      stat: skillDef.stat || (defLookup ? defLookup.stat : "Mind"),
      groupId: skillDef.groupId || (defLookup ? defLookup.groupId : ""),
      groupName: skillDef.groupName || (defLookup ? defLookup.groupName : ""),
      level: Math.min(skillDef.maxLevel || 6, Math.max(1, targetLevel)),
      costPerLevel: skillDef.costPerLevel !== undefined ? skillDef.costPerLevel : 1, // 1 CP per Level in BESM 4E
      specialization: specialization || skillDef.specialization || "",
      customDesc: skillDef.description || (defLookup ? defLookup.description : ""),
      isCustom: !defLookup
    });
    this.updatedAt = new Date().toISOString();
    return true;
  }

  updateSkillLevel(skillId, deltaOrNewLevel) {
    const item = this.skills.find(s => s.id === skillId);
    if (!item) return false;
    const newVal = typeof deltaOrNewLevel === "number" && Math.abs(deltaOrNewLevel) <= 1
      ? item.level + deltaOrNewLevel
      : deltaOrNewLevel;
    if (newVal <= 0) {
      this.removeSkill(skillId);
    } else {
      item.level = Math.min(6, Math.max(1, newVal));
      this.updatedAt = new Date().toISOString();
    }
    return true;
  }

  removeSkill(skillId) {
    this.skills = this.skills.filter(s => s.id !== skillId);
    this.updatedAt = new Date().toISOString();
    return true;
  }

  /**
   * Defects Management (BESM 4E p. 155)
   */
  addDefect(defectDef, rank = 1, customDesc = null, detail = "") {
    const defLookup = typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.getDefectDef ? BESM4E_RULES.getDefectDef(defectDef.id) : null;
    const allowsMulti = defectDef.allowMultiple || (defLookup && defLookup.allowMultiple) || (defLookup && !!defLookup.detailLabel);

    let defectId = defectDef.id;
    if (allowsMulti && this.defects.some(d => d.id === defectId)) {
      const baseId = defectDef.id.replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '');
      defectId = `${baseId}_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
    }

    const targetRank = defectDef.rank !== undefined ? defectDef.rank : rank;
    const existing = this.defects.find(d => d.id === defectId);
    if (existing) {
      const inc = (defectDef.rank !== undefined && rank === 1) ? defectDef.rank : (rank || 1);
      existing.rank = Math.min(defectDef.maxRank || 3, existing.rank + inc);
    } else {
      const baseDefId = (defectDef.defectId || defectDef.id || "").replace(/_\d+_[a-z0-9]+$/, '').replace(/_\d+$/, '').toLowerCase();
      const isCatalogDef = (defLookup !== null) || (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.defects && BESM4E_RULES.defects.some(d => d.id === baseDefId || d.id === defectDef.id || d.id === defectDef.defectId));
      const isCustomDef = !isCatalogDef && (defectDef.isCustom || (typeof defectDef.id === "string" && defectDef.id.startsWith("custom_")) || (typeof defectDef.defectId === "string" && defectDef.defectId.startsWith("custom_")));
      let chosenDetail = isCustomDef ? "" : (detail || defectDef.detail || "");
      let dName = defectDef.name;
      let effectiveCustomDesc = customDesc || defectDef.customDesc || defectDef.description || (defLookup ? defLookup.description : "");
      if (isCustomDef && (detail || defectDef.detail) && !effectiveCustomDesc) {
        effectiveCustomDesc = detail || defectDef.detail;
      }
      if (defLookup && dName && dName.includes("(") && dName.includes(")")) {
        const parenMatch = dName.match(/^([^(]+)\s*\(([^)]+)\)$/);
        if (parenMatch) {
          const prefix = parenMatch[1].trim();
          const inner = parenMatch[2].trim();
          if (prefix.toLowerCase() === defLookup.name.toLowerCase() && dName.toLowerCase() !== defLookup.name.toLowerCase()) {
            dName = defLookup.name;
            if (!chosenDetail) chosenDetail = inner;
          } else if (defLookup.id === "ism" && prefix.toLowerCase() === "ism" && dName.toLowerCase() !== defLookup.name.toLowerCase()) {
            dName = defLookup.name;
            if (!chosenDetail) chosenDetail = inner.replace(/^Prejudice\s*[—\-:]\s*/i, "").trim();
          }
        }
      }
      if (dName) {
        if (effectiveCustomDesc && dName.endsWith(` [${effectiveCustomDesc}]`)) {
          dName = dName.slice(0, -(` [${effectiveCustomDesc}]`.length)).trim();
        } else if (effectiveCustomDesc && dName.endsWith(` (${effectiveCustomDesc})`)) {
          dName = dName.slice(0, -(` (${effectiveCustomDesc})`.length)).trim();
        }
        if (chosenDetail && dName.endsWith(` [${chosenDetail}]`)) {
          dName = dName.slice(0, -(` [${chosenDetail}]`.length)).trim();
        } else if (chosenDetail && dName.endsWith(` (${chosenDetail})`)) {
          dName = dName.slice(0, -(` (${chosenDetail})`.length)).trim();
        }
      }
      this.defects.push({
        id: defectId,
        defectId: defLookup ? defLookup.id : defectDef.id,
        name: dName,
        category: defectDef.category || (defLookup ? defLookup.category : "lesser"),
        rank: Math.min(defectDef.maxRank || 3, targetRank),
        refundPerRank: defectDef.refundPerRank || (defLookup ? defLookup.refundPerRank : 1),
        detail: chosenDetail,
        customDesc: effectiveCustomDesc,
        isCustom: isCustomDef
      });
      this.defects.sort(compareTraitsAlphabetically);
    }
    this.updatedAt = new Date().toISOString();
  }

  updateDefectDetail(defectId, detail) {
    const item = this.defects.find(d => d.id === defectId);
    if (item) {
      item.detail = detail || "";
      this.defects.sort(compareTraitsAlphabetically);
      this.updatedAt = new Date().toISOString();
      return true;
    }
    return false;
  }

  updateDefectDescription(defectId, customDesc) {
    const item = this.defects.find(d => d.id === defectId);
    if (item) {
      item.customDesc = typeof customDesc === "string" ? customDesc : "";
      this.updatedAt = new Date().toISOString();
      return true;
    }
    return false;
  }

  updateDefectRank(defectId, newRank) {
    const item = this.defects.find(d => d.id === defectId);
    if (item) {
      if (newRank <= 0) {
        this.removeDefect(defectId);
      } else {
        item.rank = newRank;
        this.updatedAt = new Date().toISOString();
      }
    }
  }

  removeDefect(defectId) {
    this.defects = this.defects.filter(d => d.id !== defectId);
    this.updatedAt = new Date().toISOString();
  }

  /**
   * Trait Alphabetical Sorting Utilities
   */
  getSortedAttributes() {
    return [...this.attributes].sort(compareTraitsAlphabetically);
  }

  getSortedSkillGroups() {
    return [...this.skillGroups].sort(compareTraitsAlphabetically);
  }

  getSortedSkills() {
    return [...(this.skills || [])].sort(compareTraitsAlphabetically);
  }

  getSortedDefects() {
    return [...this.defects].sort(compareTraitsAlphabetically);
  }

  sortTraits() {
    this.attributes.sort(compareTraitsAlphabetically);
    this.skillGroups.sort(compareTraitsAlphabetically);
    this.skills.sort(compareTraitsAlphabetically);
    this.defects.sort(compareTraitsAlphabetically);
    const sortContainer = (attr) => {
      if (attr.isContainer && attr.containerTraits) {
        if (Array.isArray(attr.containerTraits.attributes)) {
          attr.containerTraits.attributes.sort(compareTraitsAlphabetically);
          attr.containerTraits.attributes.forEach(ca => {
            if (ca.isContainer) sortContainer(ca);
          });
        }
        if (Array.isArray(attr.containerTraits.skillGroups)) {
          attr.containerTraits.skillGroups.sort(compareTraitsAlphabetically);
        }
        if (Array.isArray(attr.containerTraits.skills)) {
          attr.containerTraits.skills.sort(compareTraitsAlphabetically);
        }
        if (Array.isArray(attr.containerTraits.defects)) {
          attr.containerTraits.defects.sort(compareTraitsAlphabetically);
        }
        if (Array.isArray(attr.containerTraits.weapons)) {
          attr.containerTraits.weapons.sort(compareTraitsAlphabetically);
        }
      }
    };
    this.attributes.forEach(attr => sortContainer(attr));
    this.updatedAt = new Date().toISOString();
  }

  /**
   * Weapons & Attacks Management
   */
  addWeapon(weapon) {
    const id = weapon.id || ("wpn_" + Date.now() + "_" + Math.random().toString(36).substr(2, 4));
    const lvl = parseInt(weapon.level, 10) || 1;
    const range = weapon.range || "Melee";
    const attackType = weapon.attackType || (range.toLowerCase().includes("melee") ? "melee" : "ranged");
    const name = weapon.name || "Signature Attack";
    const notes = weapon.notes || "";

    const costInfo = typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.calculateWeaponCost
      ? BESM4E_RULES.calculateWeaponCost({ level: lvl, enhancements: weapon.enhancements, limiters: weapon.limiters })
      : null;
    const enhancements = costInfo ? costInfo.enhancements : (Array.isArray(weapon.enhancements) ? weapon.enhancements : (weapon.enhancements && weapon.enhancements !== "None" ? [weapon.enhancements] : []));
    const limiters = costInfo ? costInfo.limiters : (Array.isArray(weapon.limiters) ? weapon.limiters : (weapon.limiters && weapon.limiters !== "None" ? [weapon.limiters] : []));

    const wpnObj = {
      id,
      name,
      level: lvl,
      attackType,
      range,
      enhancements,
      limiters,
      notes
    };

    const existingIdx = this.weapons.findIndex(w => w.id === id);
    if (existingIdx >= 0) {
      this.weapons[existingIdx] = wpnObj;
    } else {
      this.weapons.push(wpnObj);
    }

    // Synchronize to this.attributes as Weapon attribute
    let attr = this.attributes.find(a => a.id === id || a.weaponId === id || (a.attributeId === "weapon" && a.name === `Weapon (${name})`));
    if (attr) {
      attr.id = id;
      attr.weaponId = id;
      attr.attributeId = "weapon";
      attr.name = `Weapon (${name})`;
      attr.level = lvl;
      attr.costPerLevel = 2;
      attr.range = range;
      attr.attackType = attackType;
      attr.enhancements = enhancements;
      attr.limiters = limiters;
      attr.notes = notes;
      attr.acceptsModifiers = true;
      attr.modifierType = "weapon";
      attr.isWeaponAttr = true;
    } else {
      this.attributes.push({
        id,
        weaponId: id,
        attributeId: "weapon",
        name: `Weapon (${name})`,
        category: "combat",
        level: lvl,
        costPerLevel: 2,
        range,
        attackType,
        enhancements,
        limiters,
        notes,
        acceptsModifiers: true,
        modifierType: "weapon",
        isWeaponAttr: true
      });
    }

    this.updatedAt = new Date().toISOString();
    return wpnObj;
  }

  updateWeapon(weaponId, updatedData) {
    const wpn = this.weapons.find(w => w.id === weaponId);
    if (!wpn) return false;
    if (updatedData.name !== undefined) wpn.name = updatedData.name;
    if (updatedData.level !== undefined) wpn.level = parseInt(updatedData.level, 10) || wpn.level;
    if (updatedData.range !== undefined) wpn.range = updatedData.range;
    if (updatedData.attackType !== undefined) wpn.attackType = updatedData.attackType;
    if (updatedData.enhancements !== undefined) wpn.enhancements = updatedData.enhancements;
    if (updatedData.limiters !== undefined) wpn.limiters = updatedData.limiters;
    if (updatedData.notes !== undefined) wpn.notes = updatedData.notes;

    if (typeof BESM4E_RULES !== "undefined" && BESM4E_RULES.calculateWeaponCost) {
      const costInfo = BESM4E_RULES.calculateWeaponCost(wpn);
      wpn.enhancements = costInfo.enhancements;
      wpn.limiters = costInfo.limiters;
    }

    // Sync to attribute
    const attr = this.attributes.find(a => a.id === weaponId || a.weaponId === weaponId);
    if (attr) {
      attr.name = `Weapon (${wpn.name})`;
      attr.level = wpn.level;
      attr.range = wpn.range;
      attr.attackType = wpn.attackType;
      attr.enhancements = wpn.enhancements;
      attr.limiters = wpn.limiters;
      attr.notes = wpn.notes;
    }
    this.updatedAt = new Date().toISOString();
    return true;
  }

  updateWeaponEnhancementDescription(weaponId, enhIdOrName, description) {
    const wpn = this.weapons.find(w => w.id === weaponId);
    if (!wpn || !Array.isArray(wpn.enhancements)) return false;
    const lower = (enhIdOrName || "").toLowerCase();
    const item = wpn.enhancements.find(e => (e.instanceId && e.instanceId.toLowerCase() === lower) || (e.id && e.id.toLowerCase() === lower) || (e.name && e.name.toLowerCase() === lower));
    if (!item) return false;
    item.description = typeof description === "string" ? description.trim() : "";
    const attr = this.attributes.find(a => a.id === weaponId || a.weaponId === weaponId);
    if (attr) {
      attr.enhancements = JSON.parse(JSON.stringify(wpn.enhancements));
    }
    this.updatedAt = new Date().toISOString();
    return true;
  }

  updateWeaponLimiterDescription(weaponId, limIdOrName, description) {
    const wpn = this.weapons.find(w => w.id === weaponId);
    if (!wpn || !Array.isArray(wpn.limiters)) return false;
    const lower = (limIdOrName || "").toLowerCase();
    const item = wpn.limiters.find(l => (l.instanceId && l.instanceId.toLowerCase() === lower) || (l.id && l.id.toLowerCase() === lower) || (l.name && l.name.toLowerCase() === lower));
    if (!item) return false;
    item.description = typeof description === "string" ? description.trim() : "";
    const attr = this.attributes.find(a => a.id === weaponId || a.weaponId === weaponId);
    if (attr) {
      attr.limiters = JSON.parse(JSON.stringify(wpn.limiters));
    }
    this.updatedAt = new Date().toISOString();
    return true;
  }

  removeWeapon(weaponId) {
    this.weapons = this.weapons.filter(w => w.id !== weaponId);
    this.attributes = this.attributes.filter(a => a.id !== weaponId && a.weaponId !== weaponId);
    this.updatedAt = new Date().toISOString();
    return true;
  }

  /**
   * Live In-Play Damage and Healing
   */
  applyDamage(amount, bypassArmor = false) {
    const derived = this.getDerived();
    let effectiveDamage = amount;

    if (!bypassArmor && derived.armorRating > 0) {
      effectiveDamage = Math.max(0, amount - derived.armorRating);
    }

    this.currentHealth = Math.max(0, this.currentHealth - effectiveDamage);
    this.updatedAt = new Date().toISOString();
    return {
      damageDealt: effectiveDamage,
      absorbedByArmor: Math.min(amount, derived.armorRating),
      remainingHealth: this.currentHealth,
      isShocked: effectiveDamage >= derived.shockThreshold,
      isIncapacitated: this.currentHealth <= 0
    };
  }

  applyHealing(amount, allowOverheal = true) {
    const derived = this.getDerived();
    if (allowOverheal) {
      this.currentHealth = Math.max(0, (this.currentHealth || 0) + amount);
    } else {
      this.currentHealth = Math.min(derived.maxHealth, Math.max(0, (this.currentHealth || 0) + amount));
    }
    this.updatedAt = new Date().toISOString();
    return this.currentHealth;
  }

  addHealth(amount) {
    return this.applyHealing(amount, true);
  }

  spendEnergy(amount) {
    if (this.currentEnergy >= amount) {
      this.currentEnergy -= amount;
      this.updatedAt = new Date().toISOString();
      return true;
    }
    return false;
  }

  restoreEnergy(amount) {
    const derived = this.getDerived();
    this.currentEnergy = Math.min(derived.maxEnergy, this.currentEnergy + amount);
    this.updatedAt = new Date().toISOString();
    return this.currentEnergy;
  }

  /**
   * Reset Health Points to maximum (preserves active tactical conditions)
   */
  resetHealth() {
    const derived = this.getDerived();
    this.currentHealth = derived.maxHealth;
    this.updatedAt = new Date().toISOString();
    return this.currentHealth;
  }

  /**
   * Reset Energy Points to maximum (preserves active tactical conditions)
   */
  resetEnergy() {
    const derived = this.getDerived();
    this.currentEnergy = derived.maxEnergy;
    this.updatedAt = new Date().toISOString();
    return this.currentEnergy;
  }

  fullRest() {
    const derived = this.getDerived();
    this.currentHealth = derived.maxHealth;
    this.currentEnergy = derived.maxEnergy;
    this.conditions = [];
    this.updatedAt = new Date().toISOString();
  }

  /**
   * Add a roll record to the character's roll history
   * @param {Object} rollRecord
   */
  addRollHistory(rollRecord) {
    if (!Array.isArray(this.rollHistory)) {
      this.rollHistory = [];
    }
    if (rollRecord && typeof rollRecord === "object") {
      this.rollHistory.unshift(JSON.parse(JSON.stringify(rollRecord)));
      if (this.rollHistory.length > 50) {
        this.rollHistory.pop();
      }
      this.updatedAt = new Date().toISOString();
    }
  }

  /**
   * Clear all roll history for this character
   */
  clearRollHistory() {
    this.rollHistory = [];
    this.updatedAt = new Date().toISOString();
  }

  /**
   * Get the most recent roll from history
   * @returns {Object|null}
   */
  getLastRoll() {
    if (Array.isArray(this.rollHistory) && this.rollHistory.length > 0) {
      return this.rollHistory[0];
    }
    return null;
  }

  /**
   * Create an isolated deep snapshot of character state for history rollback
   */
  createSnapshot() {
    return {
      name: this.name,
      player: this.player,
      campaign: this.campaign,
      concept: this.concept,
      race: this.race,
      characterClass: this.characterClass,
      appliedRaceTemplateId: this.appliedRaceTemplateId,
      appliedClassTemplateId: this.appliedClassTemplateId,
      appliedArchetypeId: this.appliedArchetypeId,
      _raceStatsContrib: this._raceStatsContrib ? { ...this._raceStatsContrib } : null,
      _classStatsContrib: this._classStatsContrib ? { ...this._classStatsContrib } : null,
      _archetypeStatsContrib: this._archetypeStatsContrib ? { ...this._archetypeStatsContrib } : null,
      _raceConceptContrib: this._raceConceptContrib || null,
      _classConceptContrib: this._classConceptContrib || null,
      _archetypeConceptContrib: this._archetypeConceptContrib || null,
      _classGearContrib: this._classGearContrib || null,
      _archetypeGearContrib: this._archetypeGearContrib || null,
      tier: this.tier,
      customPointBudget: this.customPointBudget,
      stats: { ...this.stats },
      attributes: JSON.parse(JSON.stringify(this.attributes || [])),
      skillGroups: JSON.parse(JSON.stringify(this.skillGroups || [])),
      skills: JSON.parse(JSON.stringify(this.skills || [])),
      defects: JSON.parse(JSON.stringify(this.defects || [])),
      weapons: JSON.parse(JSON.stringify(this.weapons || [])),
      gear: this.gear,
      backstory: this.backstory,
      appearance: this.appearance,
      alliesEnemies: this.alliesEnemies,
      earnedXP: this.earnedXP,
      currentHealth: this.currentHealth,
      currentEnergy: this.currentEnergy,
      conditions: [...(this.conditions || [])],
      sessionNotes: this.sessionNotes
    };
  }

  /**
   * Restore character state from a previously captured snapshot
   */
  restoreFromSnapshot(snapshot) {
    if (!snapshot) return false;
    if (snapshot.name !== undefined) this.name = snapshot.name;
    if (snapshot.player !== undefined) this.player = snapshot.player;
    if (snapshot.campaign !== undefined) this.campaign = snapshot.campaign;
    if (snapshot.concept !== undefined) this.concept = snapshot.concept;
    if (snapshot.race !== undefined) this.race = snapshot.race;
    if (snapshot.characterClass !== undefined) this.characterClass = snapshot.characterClass;
    this.appliedRaceTemplateId = snapshot.appliedRaceTemplateId || null;
    this.appliedClassTemplateId = snapshot.appliedClassTemplateId || null;
    this.appliedArchetypeId = snapshot.appliedArchetypeId || null;
    this._raceStatsContrib = snapshot._raceStatsContrib ? { ...snapshot._raceStatsContrib } : null;
    this._classStatsContrib = snapshot._classStatsContrib ? { ...snapshot._classStatsContrib } : null;
    this._archetypeStatsContrib = snapshot._archetypeStatsContrib ? { ...snapshot._archetypeStatsContrib } : null;
    this._raceConceptContrib = snapshot._raceConceptContrib || null;
    this._classConceptContrib = snapshot._classConceptContrib || null;
    this._archetypeConceptContrib = snapshot._archetypeConceptContrib || null;
    this._classGearContrib = snapshot._classGearContrib || null;
    this._archetypeGearContrib = snapshot._archetypeGearContrib || null;
    if (snapshot.tier !== undefined) this.tier = snapshot.tier;
    if (snapshot.customPointBudget !== undefined) this.customPointBudget = snapshot.customPointBudget;
    if (snapshot.stats) {
      this.stats = {
        body: snapshot.stats.body || 0,
        mind: snapshot.stats.mind || 0,
        soul: snapshot.stats.soul || 0
      };
    }
    this.attributes = Array.isArray(snapshot.attributes) ? JSON.parse(JSON.stringify(snapshot.attributes)) : [];
    this.skillGroups = Array.isArray(snapshot.skillGroups) ? JSON.parse(JSON.stringify(snapshot.skillGroups)) : [];
    this.skills = Array.isArray(snapshot.skills) ? JSON.parse(JSON.stringify(snapshot.skills)) : [];
    this.defects = Array.isArray(snapshot.defects) ? JSON.parse(JSON.stringify(snapshot.defects)) : [];
    this.weapons = Array.isArray(snapshot.weapons) ? JSON.parse(JSON.stringify(snapshot.weapons)) : [];
    this.normalizeContainerAttributes();

    if (snapshot.gear !== undefined) this.gear = snapshot.gear;
    if (snapshot.backstory !== undefined) this.backstory = snapshot.backstory;
    if (snapshot.appearance !== undefined) this.appearance = snapshot.appearance;
    if (snapshot.alliesEnemies !== undefined) this.alliesEnemies = snapshot.alliesEnemies;
    if (typeof snapshot.earnedXP === "number") this.earnedXP = snapshot.earnedXP;
    if (typeof snapshot.currentHealth === "number") this.currentHealth = snapshot.currentHealth;
    if (typeof snapshot.currentEnergy === "number") this.currentEnergy = snapshot.currentEnergy;
    if (Array.isArray(snapshot.conditions)) this.conditions = [...snapshot.conditions];
    if (snapshot.sessionNotes !== undefined) this.sessionNotes = snapshot.sessionNotes;

    this.updatedAt = new Date().toISOString();
    return true;
  }

  /**
   * Advancement & XP Recording (stores snapshot with each milestone)
   */
  recordAdvancement(actionText, xpCost = 0, notes = "", snapshot = null) {
    const snap = snapshot || this.createSnapshot();
    this.advancementLog.unshift({
      id: "log_" + Date.now() + "_" + Math.random().toString(36).substr(2, 6),
      date: new Date().toISOString().split("T")[0],
      action: actionText,
      xpChange: xpCost,
      notes: notes,
      snapshot: snap
    });
    this.updatedAt = new Date().toISOString();
  }

  /**
   * Rollback character state to an earlier history log milestone
   */
  rollbackToHistory(index) {
    if (index < 0 || index >= this.advancementLog.length) return false;
    const targetEntry = this.advancementLog[index];
    const targetAction = targetEntry.action || "Milestone";
    const targetDate = targetEntry.date || "";

    if (targetEntry.snapshot) {
      this.restoreFromSnapshot(targetEntry.snapshot);
    } else {
      // Fallback for legacy log entries without snapshot: calculate net XP changes
      let netXPChange = 0;
      for (let i = 0; i < index; i++) {
        if (typeof this.advancementLog[i].xpChange === "number") {
          netXPChange += this.advancementLog[i].xpChange;
        }
      }
      this.earnedXP = Math.max(0, (this.earnedXP || 0) - netXPChange);
    }

    // Prune entries that occurred after this milestone (indices 0 to index - 1)
    if (index > 0) {
      this.advancementLog.splice(0, index);
    }

    // Record the rollback event
    this.recordAdvancement(
      "History Rollback",
      0,
      `Rolled back character state to milestone: "${targetAction}" (${targetDate})`
    );

    this.updatedAt = new Date().toISOString();
    return true;
  }

  addXP(amount, notes = "Session reward") {
    const pts = parseInt(amount, 10) || 0;
    if (pts > 0) {
      this.earnedXP += pts;
      this.recordAdvancement(`Awarded ${pts} XP`, pts, notes);
    }
  }

  removeXP(amount, notes = "Manual deduction") {
    const pts = parseInt(amount, 10) || 0;
    if (pts > 0) {
      const actualDeduction = Math.min(this.earnedXP || 0, pts);
      this.earnedXP = Math.max(0, (this.earnedXP || 0) - actualDeduction);
      this.recordAdvancement(`Deducted ${actualDeduction} XP`, -actualDeduction, notes);
      return actualDeduction;
    }
    return 0;
  }

  setEarnedXP(targetXP, notes = "Adjusted XP") {
    const target = Math.max(0, parseInt(targetXP, 10) || 0);
    const oldXP = this.earnedXP || 0;
    const diff = target - oldXP;
    this.earnedXP = target;
    if (diff !== 0) {
      const action = diff > 0 ? `Adjusted +${diff} XP` : `Adjusted ${diff} XP`;
      this.recordAdvancement(action, diff, notes);
    }
    return target;
  }

  deleteAdvancementLog(index, adjustEarnedXP = true) {
    if (index < 0 || index >= this.advancementLog.length) return null;
    const [entry] = this.advancementLog.splice(index, 1);
    if (adjustEarnedXP && entry && typeof entry.xpChange === "number" && entry.xpChange !== 0) {
      this.earnedXP = Math.max(0, (this.earnedXP || 0) - entry.xpChange);
    }
    this.updatedAt = new Date().toISOString();
    return entry;
  }

  /**
   * Clone character
   */
  clone() {
    const copy = new BESM4ECharacter(JSON.parse(JSON.stringify(this)));
    copy.id = "char_" + Date.now() + "_" + Math.random().toString(36).substr(2, 6);
    copy.name = this.name ? `${this.name} (Copy)` : "Untitled Character (Copy)";
    copy.createdAt = new Date().toISOString();
    copy.updatedAt = new Date().toISOString();
    return copy;
  }

  /**
   * Serialization
   */
  toJSON() {
    return {
      version: BESM4E_RULES.version,
      system: BESM4E_RULES.systemName,
      id: this.id,
      name: this.name,
      player: this.player,
      campaign: this.campaign,
      concept: this.concept,
      race: this.race,
      characterClass: this.characterClass,
      appliedRaceTemplateId: this.appliedRaceTemplateId,
      appliedClassTemplateId: this.appliedClassTemplateId,
      appliedArchetypeId: this.appliedArchetypeId,
      _raceStatsContrib: this._raceStatsContrib ? { ...this._raceStatsContrib } : null,
      _classStatsContrib: this._classStatsContrib ? { ...this._classStatsContrib } : null,
      _archetypeStatsContrib: this._archetypeStatsContrib ? { ...this._archetypeStatsContrib } : null,
      _raceConceptContrib: this._raceConceptContrib || null,
      _classConceptContrib: this._classConceptContrib || null,
      _archetypeConceptContrib: this._archetypeConceptContrib || null,
      _classGearContrib: this._classGearContrib || null,
      _archetypeGearContrib: this._archetypeGearContrib || null,
      tier: this.tier,
      customPointBudget: this.customPointBudget,
      stats: { ...this.stats },
      attributes: JSON.parse(JSON.stringify(this.attributes)),
      skillGroups: JSON.parse(JSON.stringify(this.skillGroups)),
      skills: JSON.parse(JSON.stringify(this.skills || [])),
      defects: JSON.parse(JSON.stringify(this.defects)),
      weapons: JSON.parse(JSON.stringify(this.weapons)),
      gear: this.gear,
      backstory: this.backstory,
      appearance: this.appearance,
      alliesEnemies: this.alliesEnemies,
      earnedXP: this.earnedXP,
      advancementLog: JSON.parse(JSON.stringify(this.advancementLog)),
      currentHealth: this.currentHealth,
      currentEnergy: this.currentEnergy,
      conditions: [...this.conditions],
      sessionNotes: this.sessionNotes,
      rollHistory: JSON.parse(JSON.stringify(this.rollHistory || [])),
      createdAt: this.createdAt,
      updatedAt: this.updatedAt
    };
  }

  /**
   * Resolve an Archetype Template by ID or name
   */
  _resolveArchetypeTemplate(idOrName) {
    if (!idOrName) return null;
    const rules = _getRules();
    if (!rules) return null;
    const str = String(idOrName).trim();
    if (!str) return null;
    const lower = str.toLowerCase();
    if (typeof rules.getArchetypeTemplate === "function") {
      const direct = rules.getArchetypeTemplate(str);
      if (direct) return direct;
    }
    if (Array.isArray(rules.templates)) {
      return rules.templates.find(t =>
        t.id.toLowerCase() === lower ||
        t.name.toLowerCase() === lower ||
        t.name.replace(/\s*\(.*\)/, "").trim().toLowerCase() === lower ||
        t.name.toLowerCase().startsWith(lower)
      ) || null;
    }
    return null;
  }

  /**
   * Remove previously applied archetype template traits
   */
  removeArchetypeTemplate() {
    const tmpl = this._resolveArchetypeTemplate(this.appliedArchetypeId);
    const hasTaggedTraits = (this.attributes || []).some(a => a && (a._archetypeContrib || a._fromArchetypeTemplate || (a.id && a.id.startsWith("wpn_archetype_"))))
      || (this.defects || []).some(d => d && (d._archetypeContrib || d._fromArchetypeTemplate))
      || (this.skillGroups || []).some(s => s && (s._archetypeContrib || s._fromArchetypeTemplate))
      || (this.skills || []).some(s => s && (s._archetypeContrib || s._fromArchetypeTemplate))
      || (this.weapons || []).some(w => w && (w._fromArchetypeTemplate || (w.id && w.id.startsWith("wpn_archetype_"))));

    if (!this.appliedArchetypeId && !tmpl && !hasTaggedTraits && !this._archetypeStatsContrib) {
      return false;
    }

    const activeRaceTmpl = this._resolveRaceTemplate(this.appliedRaceTemplateId || this.race);
    const activeClassTmpl = this._resolveClassTemplate(this.appliedClassTemplateId || this.characterClass);

    // 1. Revert Stat Adjustments
    const statsToSub = this._archetypeStatsContrib || (tmpl && tmpl.stats) || null;
    if (statsToSub) {
      if (typeof statsToSub.body === "number") this.stats.body = Math.max(0, (this.stats.body || 0) - statsToSub.body);
      if (typeof statsToSub.mind === "number") this.stats.mind = Math.max(0, (this.stats.mind || 0) - statsToSub.mind);
      if (typeof statsToSub.soul === "number") this.stats.soul = Math.max(0, (this.stats.soul || 0) - statsToSub.soul);
    }
    this._archetypeStatsContrib = null;

    // 2. Revert Concept if it was contributed by the archetype
    if (this.concept && (this.concept === this._archetypeConceptContrib || (tmpl && tmpl.concept && this.concept === tmpl.concept))) {
      this.concept = this._classConceptContrib || (activeClassTmpl && activeClassTmpl.concept) || this._raceConceptContrib || (activeRaceTmpl && activeRaceTmpl.concept) || "";
    }
    this._archetypeConceptContrib = null;

    // 3. Remove Archetype Weapons
    const tmplWeaponNames = new Set((tmpl && Array.isArray(tmpl.weapons) ? tmpl.weapons : []).map(w => w.name));
    this.weapons = (this.weapons || []).filter(w => {
      if (!w) return false;
      if (w._fromArchetypeTemplate || (w.id && w.id.startsWith("wpn_archetype_"))) return false;
      if (!w._fromRaceTemplate && !w._fromClassTemplate && !(w.id && (w.id.startsWith("wpn_race_") || w.id.startsWith("wpn_class_"))) && tmplWeaponNames.has(w.name)) return false;
      return true;
    });
    this.attributes = (this.attributes || []).filter(a => {
      if (!a) return false;
      if (a.id && a.id.startsWith("wpn_archetype_")) return false;
      if (a._fromArchetypeTemplate && (a.attributeId === "weapon" || a.id === "weapon")) return false;
      return true;
    });

    // 4. Remove Archetype Skill Groups
    const handledSgIds = new Set();
    for (let i = this.skillGroups.length - 1; i >= 0; i--) {
      const sg = this.skillGroups[i];
      if (sg && (sg._archetypeContrib || sg._fromArchetypeTemplate)) {
        handledSgIds.add(sg.id);
        if (!sg._raceContrib && !sg._classContrib && (!sg._manualLevel || sg._manualLevel <= 0)) {
          this.skillGroups.splice(i, 1);
        } else {
          delete sg._archetypeContrib;
          delete sg._fromArchetypeTemplate;
          sg.level = (sg._manualLevel || 0)
            + (sg._raceContrib ? (sg._raceContrib.level || 0) : 0)
            + (sg._classContrib ? (sg._classContrib.level || 0) : 0);
          if (sg.level <= 0) this.skillGroups.splice(i, 1);
        }
      }
    }
    if (tmpl && Array.isArray(tmpl.skillGroups)) {
      tmpl.skillGroups.forEach(sg => {
        if (handledSgIds.has(sg.id)) return;
        const idx = this.skillGroups.findIndex(s => s.id === sg.id && !s._fromRaceTemplate && !s._fromClassTemplate);
        if (idx >= 0) {
          this.skillGroups[idx].level = (this.skillGroups[idx].level || 0) - (sg.level || 1);
          if (this.skillGroups[idx].level <= 0) this.skillGroups.splice(idx, 1);
        }
      });
    }

    // 5. Remove Archetype Individual Skills
    if (Array.isArray(this.skills)) {
      const handledSkIds = new Set();
      for (let i = this.skills.length - 1; i >= 0; i--) {
        const sk = this.skills[i];
        if (sk && (sk._archetypeContrib || sk._fromArchetypeTemplate)) {
          handledSkIds.add(sk.id);
          if (!sk._raceContrib && !sk._classContrib && (!sk._manualLevel || sk._manualLevel <= 0)) {
            this.skills.splice(i, 1);
          } else {
            delete sk._archetypeContrib;
            delete sk._fromArchetypeTemplate;
            sk.level = (sk._manualLevel || 0)
              + (sk._raceContrib ? (sk._raceContrib.level || 0) : 0)
              + (sk._classContrib ? (sk._classContrib.level || 0) : 0);
            if (sk.level <= 0) this.skills.splice(i, 1);
          }
        }
      }
      if (tmpl && Array.isArray(tmpl.skills)) {
        tmpl.skills.forEach(sk => {
          if (handledSkIds.has(sk.id)) return;
          const idx = this.skills.findIndex(s => s.id === sk.id && !s._fromRaceTemplate && !s._fromClassTemplate);
          if (idx >= 0) {
            this.skills[idx].level = (this.skills[idx].level || 0) - (sk.level || 1);
            if (this.skills[idx].level <= 0) this.skills.splice(idx, 1);
          }
        });
      }
    }

    // 6. Remove Archetype Attributes
    for (let i = this.attributes.length - 1; i >= 0; i--) {
      const a = this.attributes[i];
      if (a && (a._archetypeContrib || a._fromArchetypeTemplate)) {
        if (!a._raceContrib && !a._classContrib && (!a._manualLevel || a._manualLevel <= 0)) {
          this.attributes.splice(i, 1);
        } else {
          delete a._archetypeContrib;
          delete a._fromArchetypeTemplate;
          this._syncAttributeFromContribs(a);
          if (a.level <= 0) this.attributes.splice(i, 1);
        }
      }
    }

    // 7. Remove Archetype Defects
    for (let i = this.defects.length - 1; i >= 0; i--) {
      const d = this.defects[i];
      if (d && (d._archetypeContrib || d._fromArchetypeTemplate)) {
        if (!d._raceContrib && !d._classContrib && (!d._manualRank || d._manualRank <= 0)) {
          this.defects.splice(i, 1);
        } else {
          delete d._archetypeContrib;
          delete d._fromArchetypeTemplate;
          this._syncDefectFromContribs(d);
          if (d.rank <= 0) this.defects.splice(i, 1);
        }
      }
    }

    // 8. Revert Archetype Gear
    if (this._archetypeGearContrib && this.gear) {
      this.gear = this.gear.replace(this._archetypeGearContrib, "").replace(/^,\s*|,\s*$/g, "").replace(/,\s*,/g, ", ").trim();
      this._archetypeGearContrib = null;
    }

    this.appliedArchetypeId = null;
    this._normalizeTemplateTraitIds();
    this.normalizeContainerAttributes();

    const derived = this.getDerived();
    this.currentHealth = derived.maxHealth;
    this.currentEnergy = derived.maxEnergy;
    this.updatedAt = new Date().toISOString();
    return true;
  }

  /**
   * Apply an Archetype Template package to the character
   * Preserves currently added options (race, class, custom traits) by default
   */
  applyArchetypeTemplate(templateId, options = {}) {
    const tmpl = this._resolveArchetypeTemplate(templateId);
    if (!tmpl) return false;

    if (options.clearExisting) {
      this.race = "";
      this.characterClass = "";
      this.appliedRaceTemplateId = null;
      this.appliedClassTemplateId = null;
      this._raceStatsContrib = null;
      this._classStatsContrib = null;
      this._raceConceptContrib = null;
      this._classConceptContrib = null;
      this._classGearContrib = null;
      this.attributes = [];
      this.skillGroups = [];
      this.skills = [];
      this.defects = [];
      this.weapons = [];
      this.gear = "";
      this.stats = { body: 0, mind: 0, soul: 0 };
    } else {
      if (
        this.appliedArchetypeId ||
        this._archetypeStatsContrib ||
        (this.attributes || []).some(a => a && (a._archetypeContrib || a._fromArchetypeTemplate || (a.id && a.id.startsWith("wpn_archetype_")))) ||
        (this.defects || []).some(d => d && (d._archetypeContrib || d._fromArchetypeTemplate)) ||
        (this.skillGroups || []).some(s => s && (s._archetypeContrib || s._fromArchetypeTemplate)) ||
        (this.skills || []).some(s => s && (s._archetypeContrib || s._fromArchetypeTemplate))
      ) {
        this.removeArchetypeTemplate();
      }
    }

    this.appliedArchetypeId = tmpl.id;
    this._archetypeConceptContrib = tmpl.concept || null;
    if (tmpl.concept && !this.concept) {
      this.concept = tmpl.concept;
    }
    this.tier = tmpl.tier || "heroic";
    this.customPointBudget = tmpl.points || 75;

    // Apply Stat Adjustments: Archetype base stats
    this._archetypeStatsContrib = {
      body: (tmpl.stats && typeof tmpl.stats.body === "number") ? tmpl.stats.body : 0,
      mind: (tmpl.stats && typeof tmpl.stats.mind === "number") ? tmpl.stats.mind : 0,
      soul: (tmpl.stats && typeof tmpl.stats.soul === "number") ? tmpl.stats.soul : 0
    };
    if (this._archetypeStatsContrib.body) this.stats.body = (this.stats.body || 0) + this._archetypeStatsContrib.body;
    if (this._archetypeStatsContrib.mind) this.stats.mind = (this.stats.mind || 0) + this._archetypeStatsContrib.mind;
    if (this._archetypeStatsContrib.soul) this.stats.soul = (this.stats.soul || 0) + this._archetypeStatsContrib.soul;

    // Apply Skill Groups & Individual Skills
    this._applyTemplateSkillGroups(tmpl, "archetype");
    this._applyTemplateSkills(tmpl, "archetype");

    // Apply Attributes (excluding direct weapons)
    this._applyTemplateAttributes(tmpl, "archetype");

    // Apply Defects
    this._applyTemplateDefects(tmpl, "archetype");

    // Apply Weapons
    if (Array.isArray(tmpl.weapons)) {
      tmpl.weapons.forEach((w, idx) => {
        const wpnId = `wpn_archetype_${tmpl.id}_${idx + 1}`;
        const lvl = parseInt(w.level, 10) || 1;
        const range = w.range || "Melee";
        const attackType = w.attackType || (range.toLowerCase().includes("melee") ? "melee" : "ranged");
        const wpnObj = {
          ...w,
          id: wpnId,
          level: lvl,
          range: range,
          attackType: attackType,
          _fromArchetypeTemplate: tmpl.id
        };
        this.weapons.push(wpnObj);

        this.attributes.push({
          id: wpnId,
          attributeId: "weapon",
          weaponId: wpnId,
          name: `Weapon (${w.name})`,
          level: lvl,
          costPerLevel: 2,
          customDesc: `${attackType === "melee" ? "Melee Attack" : "Ranged Attack"}, Range: ${range}`,
          enhancements: w.enhancements || "",
          limiters: w.limiters || "",
          _fromArchetypeTemplate: tmpl.id
        });
      });
    }

    // Apply Gear
    if (tmpl.gear) {
      this._archetypeGearContrib = tmpl.gear;
      if (this.gear && this.gear.trim()) {
        if (!this.gear.includes(tmpl.gear)) {
          this.gear = `${this.gear.trim()}, ${tmpl.gear}`;
        }
      } else {
        this.gear = tmpl.gear;
      }
    }

    this.normalizeContainerAttributes();

    const derived = this.getDerived();
    this.currentHealth = derived.maxHealth;
    this.currentEnergy = derived.maxEnergy;

    this.recordAdvancement("Archetype Template Applied", 0, `Applied archetype: ${tmpl.name} (${tmpl.points} CP)`);
    this.updatedAt = new Date().toISOString();
    return true;
  }

  /**
   * Load archetype template (alias for applyArchetypeTemplate)
   * When loading an archetype preset, it replaces any currently added character options by default
   */
  loadTemplate(templateId, options = {}) {
    const clear = options.clearExisting !== false;
    return this.applyArchetypeTemplate(templateId, { ...options, clearExisting: clear });
  }

  /**
   * Resolve a Race Template by ID or name (with fallback for stripped parentheticals)
   */
  _resolveRaceTemplate(idOrName) {
    if (!idOrName) return null;
    const rules = _getRules();
    if (!rules) return null;
    const str = String(idOrName).trim();
    if (!str) return null;
    const lower = str.toLowerCase();
    if (typeof rules.getRaceTemplate === "function") {
      const direct = rules.getRaceTemplate(str);
      if (direct) return direct;
    }
    if (Array.isArray(rules.raceTemplates)) {
      return rules.raceTemplates.find(r =>
        r.id.toLowerCase() === lower ||
        r.name.toLowerCase() === lower ||
        r.name.replace(/\s*\(.*\)/, "").trim().toLowerCase() === lower
      ) || null;
    }
    return null;
  }

  /**
   * Resolve a Class Template by ID or name (with fallback for stripped parentheticals)
   */
  _resolveClassTemplate(idOrName) {
    if (!idOrName) return null;
    const rules = _getRules();
    if (!rules) return null;
    const str = String(idOrName).trim();
    if (!str) return null;
    const lower = str.toLowerCase();
    if (typeof rules.getClassTemplate === "function") {
      const direct = rules.getClassTemplate(str);
      if (direct) return direct;
    }
    if (Array.isArray(rules.classTemplates)) {
      return rules.classTemplates.find(c =>
        c.id.toLowerCase() === lower ||
        c.name.toLowerCase() === lower ||
        c.name.replace(/\s*\(.*\)/, "").trim().toLowerCase() === lower
      ) || null;
    }
    return null;
  }

  /**
   * Prepare normalized attribute snapshot for template comparison & restoration
   */
  _prepareTemplateAttributeSnapshot(attr) {
    const copy = JSON.parse(JSON.stringify(attr));
    const baseId = (copy.attributeId || copy.id || "").replace(/_\d+_[a-z0-9]+$/, "").replace(/_\d+$/, "");
    const rules = _getRules();
    const def = rules && typeof rules.getAttributeDef === "function" ? rules.getAttributeDef(baseId) : null;
    if (def && def.id !== "weapon" && def.detailLabel && !copy.detail && copy.name && copy.name.includes("(") && copy.name.includes(")")) {
      const parenMatch = copy.name.match(/^([^(]+)\s*\(([^)]+)\)$/);
      if (parenMatch && parenMatch[1].trim().toLowerCase() === def.name.toLowerCase()) {
        copy.name = def.name;
        copy.detail = parenMatch[2].trim();
      }
    }
    const isCont = Boolean(
      copy.isContainer ||
      ["item", "companion", "alternate_form", "minions", "chassis"].includes(baseId)
    );
    return {
      baseId,
      isCont,
      name: copy.name || (def ? def.name : baseId),
      detail: copy.detail || "",
      subTrait: copy.subTrait || "",
      customDesc: copy.customDesc || "",
      level: copy.level || 1,
      costPerLevel: copy.costPerLevel !== undefined ? copy.costPerLevel : (def ? def.costPerLevel : 1),
      category: copy.category || (def ? def.category : "supernatural"),
      enhancements: copy.enhancements,
      limiters: copy.limiters
    };
  }

  /**
   * Prepare normalized defect snapshot for template comparison & restoration
   */
  _prepareTemplateDefectSnapshot(defect) {
    const copy = JSON.parse(JSON.stringify(defect));
    const baseId = (copy.defectId || copy.id || "").replace(/_\d+_[a-z0-9]+$/, "").replace(/_\d+$/, "");
    const rules = _getRules();
    const def = rules && typeof rules.getDefectDef === "function" ? rules.getDefectDef(baseId) : null;
    if (def && copy.name && copy.name.includes("(") && copy.name.includes(")")) {
      const parenMatch = copy.name.match(/^([^(]+)\s*\(([^)]+)\)$/);
      if (parenMatch) {
        const prefix = parenMatch[1].trim();
        const inner = parenMatch[2].trim();
        if (prefix.toLowerCase() === def.name.toLowerCase() && copy.name.toLowerCase() !== def.name.toLowerCase()) {
          copy.name = def.name;
          if (!copy.detail) copy.detail = inner;
        } else if (def.id === "ism" && prefix.toLowerCase() === "ism" && copy.name.toLowerCase() !== def.name.toLowerCase()) {
          copy.name = def.name;
          if (!copy.detail) copy.detail = inner.replace(/^Prejudice\s*[—\-:]\s*/i, "").trim();
        }
      }
    }
    return {
      baseId,
      name: copy.name || (def ? def.name : baseId),
      detail: copy.detail || "",
      customDesc: copy.customDesc || "",
      rank: copy.rank || 1
    };
  }

  /**
   * Synchronize an attribute's level and display properties from its active manual/race/class contributions
   */
  _syncAttributeFromContribs(attr) {
    if (!attr) return;
    const manualLvl = attr._manualLevel || 0;
    const raceLvl = attr._raceContrib ? (attr._raceContrib.level || 0) : 0;
    const classLvl = attr._classContrib ? (attr._classContrib.level || 0) : 0;
    const archetypeLvl = attr._archetypeContrib ? (attr._archetypeContrib.level || 0) : 0;
    attr.level = manualLvl + raceLvl + classLvl + archetypeLvl;

    const activeSnap = (attr._archetypeContrib && attr._archetypeContrib.snapshot)
      || (attr._classContrib && attr._classContrib.snapshot)
      || (attr._raceContrib && attr._raceContrib.snapshot)
      || attr._manualSnapshot
      || null;
    if (activeSnap) {
      attr.name = activeSnap.name;
      if (activeSnap.detail) {
        attr.detail = activeSnap.detail;
      } else {
        delete attr.detail;
      }
      if (activeSnap.subTrait) {
        attr.subTrait = activeSnap.subTrait;
      } else {
        const rules = _getRules();
        const def = rules && typeof rules.getAttributeDef === "function" ? rules.getAttributeDef(attr.attributeId || attr.id) : null;
        if (def && Array.isArray(def.subTraits) && def.subTraits.length > 0 && attr.subTrait) {
          attr.subTrait = def.subTraits[0];
        } else {
          delete attr.subTrait;
        }
      }
      attr.customDesc = activeSnap.customDesc || "";
    }
  }

  /**
   * Synchronize a defect's rank and display properties from its active manual/race/class contributions
   */
  _syncDefectFromContribs(defect) {
    if (!defect) return;
    const manualRank = defect._manualRank || 0;
    const raceRank = defect._raceContrib ? (defect._raceContrib.rank || 0) : 0;
    const classRank = defect._classContrib ? (defect._classContrib.rank || 0) : 0;
    const archetypeRank = defect._archetypeContrib ? (defect._archetypeContrib.rank || 0) : 0;
    defect.rank = manualRank + raceRank + classRank + archetypeRank;

    const activeSnap = (defect._archetypeContrib && defect._archetypeContrib.snapshot)
      || (defect._classContrib && defect._classContrib.snapshot)
      || (defect._raceContrib && defect._raceContrib.snapshot)
      || defect._manualSnapshot
      || null;
    if (activeSnap) {
      defect.name = activeSnap.name;
      if (activeSnap.detail) {
        defect.detail = activeSnap.detail;
      } else {
        delete defect.detail;
      }
      defect.customDesc = activeSnap.customDesc || "";
    }
  }

  /**
   * Normalize suffixed template trait IDs back to their base IDs when no collision exists
   */
  _normalizeTemplateTraitIds() {
    if (Array.isArray(this.attributes)) {
      this.attributes.forEach(a => {
        if (!a || a.attributeId === "weapon" || a.id === "weapon") return;
        const baseId = a.attributeId;
        if (baseId && a.id !== baseId && (a._raceContrib || a._classContrib || a._archetypeContrib || a._fromRaceTemplate || a._fromClassTemplate || a._fromArchetypeTemplate)) {
          const hasCollision = this.attributes.some(other => other !== a && other.id === baseId);
          if (!hasCollision) {
            a.id = baseId;
          }
        }
      });
    }
    if (Array.isArray(this.defects)) {
      this.defects.forEach(d => {
        if (!d) return;
        const baseId = d.defectId;
        if (baseId && d.id !== baseId && (d._raceContrib || d._classContrib || d._archetypeContrib || d._fromRaceTemplate || d._fromClassTemplate || d._fromArchetypeTemplate)) {
          const hasCollision = this.defects.some(other => other !== d && other.id === baseId);
          if (!hasCollision) {
            d.id = baseId;
          }
        }
      });
    }
  }

  /**
   * Apply template attributes for source ("race" or "class")
   */
  _applyTemplateAttributes(tmpl, source) {
    if (!tmpl || !Array.isArray(tmpl.attributes)) return;
    const contribKey = source === "race" ? "_raceContrib" : (source === "class" ? "_classContrib" : "_archetypeContrib");
    const fromKey = source === "race" ? "_fromRaceTemplate" : (source === "class" ? "_fromClassTemplate" : "_fromArchetypeTemplate");

    tmpl.attributes.forEach((attr, idx) => {
      if (attr.id === "weapon" || attr.attributeId === "weapon") return;
      const snap = this._prepareTemplateAttributeSnapshot(attr);

      // Find an existing attribute that represents the exact same non-container trait
      const existing = !snap.isCont ? this.attributes.find(a => {
        const aBaseId = (a.attributeId || a.id || "").replace(/_\d+_[a-z0-9]+$/, "").replace(/_\d+$/, "");
        if (aBaseId !== snap.baseId) return false;
        if (a.isContainer) return false;
        const exSnap = (a._archetypeContrib && a._archetypeContrib.snapshot)
          || (a._classContrib && a._classContrib.snapshot)
          || (a._raceContrib && a._raceContrib.snapshot)
          || a._manualSnapshot
          || this._prepareTemplateAttributeSnapshot(a);
        return (exSnap.name || "") === snap.name &&
               (exSnap.detail || "") === snap.detail &&
               (exSnap.subTrait || "") === snap.subTrait;
      }) : null;

      if (existing) {
        if (existing._manualLevel === undefined && !existing._raceContrib && !existing._classContrib && !existing._archetypeContrib) {
          existing._manualLevel = existing.level || 0;
          existing._manualSnapshot = this._prepareTemplateAttributeSnapshot(existing);
        }
        existing[fromKey] = tmpl.id;
        existing[contribKey] = {
          templateId: tmpl.id,
          level: snap.level,
          snapshot: snap
        };
        this._syncAttributeFromContribs(existing);
      } else {
        const newAttr = JSON.parse(JSON.stringify(attr));
        let attrId = snap.baseId;
        if (this.attributes.some(a => a.id === attrId)) {
          attrId = `${snap.baseId}_${source}_${tmpl.id}_${idx + 1}`;
        }
        newAttr.id = attrId;
        newAttr.attributeId = snap.baseId;
        newAttr.name = snap.name;
        if (snap.detail) newAttr.detail = snap.detail;
        if (snap.subTrait) newAttr.subTrait = snap.subTrait;
        newAttr.level = snap.level;
        newAttr._manualLevel = 0;
        newAttr[fromKey] = tmpl.id;
        newAttr[contribKey] = {
          templateId: tmpl.id,
          level: snap.level,
          snapshot: snap
        };
        this.attributes.push(newAttr);
      }
    });
  }

  /**
   * Apply template defects for source ("race" or "class")
   */
  _applyTemplateDefects(tmpl, source) {
    if (!tmpl || !Array.isArray(tmpl.defects)) return;
    const contribKey = source === "race" ? "_raceContrib" : (source === "class" ? "_classContrib" : "_archetypeContrib");
    const fromKey = source === "race" ? "_fromRaceTemplate" : (source === "class" ? "_fromClassTemplate" : "_fromArchetypeTemplate");

    tmpl.defects.forEach((defect, idx) => {
      const snap = this._prepareTemplateDefectSnapshot(defect);
      const baseId = snap.baseId;

      const existing = this.defects.find(d => {
        const dBaseId = (d.defectId || d.id || "").replace(/_\d+_[a-z0-9]+$/, "").replace(/_\d+$/, "");
        if (dBaseId !== baseId) return false;
        const exSnap = (d._archetypeContrib && d._archetypeContrib.snapshot)
          || (d._classContrib && d._classContrib.snapshot)
          || (d._raceContrib && d._raceContrib.snapshot)
          || d._manualSnapshot
          || this._prepareTemplateDefectSnapshot(d);
        return (exSnap.name || "") === snap.name && (exSnap.detail || "") === snap.detail;
      });

      if (existing) {
        if (existing._manualRank === undefined && !existing._raceContrib && !existing._classContrib && !existing._archetypeContrib) {
          existing._manualRank = existing.rank || 0;
          existing._manualSnapshot = this._prepareTemplateDefectSnapshot(existing);
        }
        existing[fromKey] = tmpl.id;
        existing[contribKey] = {
          templateId: tmpl.id,
          rank: snap.rank,
          snapshot: snap
        };
        this._syncDefectFromContribs(existing);
      } else {
        const newDef = JSON.parse(JSON.stringify(defect));
        let defId = baseId;
        if (this.defects.some(d => d.id === defId)) {
          defId = `${baseId}_${source}_${tmpl.id}_${idx + 1}`;
        }
        newDef.id = defId;
        newDef.defectId = baseId;
        newDef.name = snap.name;
        if (snap.detail) newDef.detail = snap.detail;
        newDef.rank = snap.rank;
        newDef._manualRank = 0;
        newDef[fromKey] = tmpl.id;
        newDef[contribKey] = {
          templateId: tmpl.id,
          rank: snap.rank,
          snapshot: snap
        };
        this.defects.push(newDef);
      }
    });
  }

  /**
   * Apply template skill groups for source ("race" or "class")
   */
  _applyTemplateSkillGroups(tmpl, source) {
    if (!tmpl || !Array.isArray(tmpl.skillGroups)) return;
    const contribKey = source === "race" ? "_raceContrib" : (source === "class" ? "_classContrib" : "_archetypeContrib");
    const fromKey = source === "race" ? "_fromRaceTemplate" : (source === "class" ? "_fromClassTemplate" : "_fromArchetypeTemplate");

    tmpl.skillGroups.forEach(sg => {
      const addLvl = sg.level || 1;
      const existing = this.skillGroups.find(s => s.id === sg.id);
      if (existing) {
        if (existing._manualLevel === undefined && !existing._raceContrib && !existing._classContrib && !existing._archetypeContrib) {
          existing._manualLevel = existing.level || 0;
        }
        existing[fromKey] = tmpl.id;
        existing[contribKey] = {
          templateId: tmpl.id,
          level: addLvl
        };
        existing.level = (existing._manualLevel || 0)
          + (existing._raceContrib ? (existing._raceContrib.level || 0) : 0)
          + (existing._classContrib ? (existing._classContrib.level || 0) : 0)
          + (existing._archetypeContrib ? (existing._archetypeContrib.level || 0) : 0);
      } else {
        const newSg = JSON.parse(JSON.stringify(sg));
        newSg._manualLevel = 0;
        newSg[fromKey] = tmpl.id;
        newSg[contribKey] = {
          templateId: tmpl.id,
          level: addLvl
        };
        this.skillGroups.push(newSg);
      }
    });
  }

  /**
   * Apply template individual skills for source ("race" or "class")
   */
  _applyTemplateSkills(tmpl, source) {
    if (!tmpl || !Array.isArray(tmpl.skills)) return;
    const contribKey = source === "race" ? "_raceContrib" : (source === "class" ? "_classContrib" : "_archetypeContrib");
    const fromKey = source === "race" ? "_fromRaceTemplate" : (source === "class" ? "_fromClassTemplate" : "_fromArchetypeTemplate");

    tmpl.skills.forEach(sk => {
      const addLvl = sk.level || 1;
      const existing = this.skills.find(s => s.id === sk.id);
      if (existing) {
        if (existing._manualLevel === undefined && !existing._raceContrib && !existing._classContrib && !existing._archetypeContrib) {
          existing._manualLevel = existing.level || 0;
        }
        existing[fromKey] = tmpl.id;
        existing[contribKey] = {
          templateId: tmpl.id,
          level: addLvl
        };
        existing.level = (existing._manualLevel || 0)
          + (existing._raceContrib ? (existing._raceContrib.level || 0) : 0)
          + (existing._classContrib ? (existing._classContrib.level || 0) : 0)
          + (existing._archetypeContrib ? (existing._archetypeContrib.level || 0) : 0);
      } else {
        const newSk = JSON.parse(JSON.stringify(sk));
        newSk._manualLevel = 0;
        newSk[fromKey] = tmpl.id;
        newSk[contribKey] = {
          templateId: tmpl.id,
          level: addLvl
        };
        this.skills.push(newSk);
      }
    });
  }

  /**
   * Remove previously applied race template traits
   */
  removeRaceTemplate() {
    const tmpl = this._resolveRaceTemplate(this.appliedRaceTemplateId || this.race);
    const hasTaggedTraits = (this.attributes || []).some(a => a && (a._raceContrib || a._fromRaceTemplate || (a.id && a.id.startsWith("wpn_race_"))))
      || (this.defects || []).some(d => d && (d._raceContrib || d._fromRaceTemplate))
      || (this.skillGroups || []).some(s => s && (s._raceContrib || s._fromRaceTemplate))
      || (this.skills || []).some(s => s && (s._raceContrib || s._fromRaceTemplate))
      || (this.weapons || []).some(w => w && (w._fromRaceTemplate || (w.id && w.id.startsWith("wpn_race_"))));

    if (!this.appliedRaceTemplateId && !tmpl && !hasTaggedTraits && !this._raceStatsContrib) {
      return false;
    }

    const activeClassTmpl = this._resolveClassTemplate(this.appliedClassTemplateId || this.characterClass);

    // 1. Revert Stat Adjustments
    const statsToSub = this._raceStatsContrib || (tmpl && tmpl.stats) || null;
    if (statsToSub) {
      if (typeof statsToSub.body === "number") this.stats.body = Math.max(0, (this.stats.body || 0) - statsToSub.body);
      if (typeof statsToSub.mind === "number") this.stats.mind = Math.max(0, (this.stats.mind || 0) - statsToSub.mind);
      if (typeof statsToSub.soul === "number") this.stats.soul = Math.max(0, (this.stats.soul || 0) - statsToSub.soul);
    }
    this._raceStatsContrib = null;

    // 2. Revert Concept if it came from the previous race
    if (this.concept && (this.concept === this._raceConceptContrib || (tmpl && tmpl.concept && this.concept === tmpl.concept))) {
      this.concept = this._classConceptContrib || (activeClassTmpl && activeClassTmpl.concept ? activeClassTmpl.concept : "");
    }
    this._raceConceptContrib = null;

    // 3. Remove Race Weapons
    const tmplWeaponNames = new Set((tmpl && Array.isArray(tmpl.weapons) ? tmpl.weapons : []).map(w => w.name));
    this.weapons = (this.weapons || []).filter(w => {
      if (!w) return false;
      if (w._fromRaceTemplate || (w.id && w.id.startsWith("wpn_race_"))) return false;
      if (!w._fromClassTemplate && !(w.id && w.id.startsWith("wpn_class_")) && tmplWeaponNames.has(w.name)) return false;
      return true;
    });
    this.attributes = (this.attributes || []).filter(a => {
      if (!a) return false;
      if (a.id && a.id.startsWith("wpn_race_")) return false;
      if (a._fromRaceTemplate && (a.attributeId === "weapon" || a.id === "weapon")) return false;
      return true;
    });

    // 4. Remove Race Skill Groups & Individual Skills (if any)
    const handledSgIds = new Set();
    for (let i = this.skillGroups.length - 1; i >= 0; i--) {
      const sg = this.skillGroups[i];
      if (sg && (sg._raceContrib || sg._fromRaceTemplate)) {
        handledSgIds.add(sg.id);
        if (!sg._classContrib && (!sg._manualLevel || sg._manualLevel <= 0)) {
          this.skillGroups.splice(i, 1);
        } else {
          delete sg._raceContrib;
          delete sg._fromRaceTemplate;
          sg.level = (sg._manualLevel || 0) + (sg._classContrib ? (sg._classContrib.level || 0) : 0);
          if (sg.level <= 0) this.skillGroups.splice(i, 1);
        }
      }
    }
    if (tmpl && Array.isArray(tmpl.skillGroups)) {
      tmpl.skillGroups.forEach(sg => {
        if (handledSgIds.has(sg.id)) return;
        const idx = this.skillGroups.findIndex(s => s.id === sg.id && !s._fromClassTemplate);
        if (idx >= 0) {
          this.skillGroups[idx].level = (this.skillGroups[idx].level || 0) - (sg.level || 1);
          if (this.skillGroups[idx].level <= 0) this.skillGroups.splice(idx, 1);
        }
      });
    }

    const handledSkIds = new Set();
    for (let i = (this.skills || []).length - 1; i >= 0; i--) {
      const sk = this.skills[i];
      if (sk && (sk._raceContrib || sk._fromRaceTemplate)) {
        handledSkIds.add(sk.id);
        if (!sk._classContrib && (!sk._manualLevel || sk._manualLevel <= 0)) {
          this.skills.splice(i, 1);
        } else {
          delete sk._raceContrib;
          delete sk._fromRaceTemplate;
          sk.level = (sk._manualLevel || 0) + (sk._classContrib ? (sk._classContrib.level || 0) : 0);
          if (sk.level <= 0) this.skills.splice(i, 1);
        }
      }
    }
    if (tmpl && Array.isArray(tmpl.skills)) {
      tmpl.skills.forEach(sk => {
        if (handledSkIds.has(sk.id)) return;
        const idx = this.skills.findIndex(s => s.id === sk.id && !s._fromClassTemplate);
        if (idx >= 0) {
          this.skills[idx].level = (this.skills[idx].level || 0) - (sk.level || 1);
          if (this.skills[idx].level <= 0) this.skills.splice(idx, 1);
        }
      });
    }

    // 5. Remove Race Attributes
    const handledAttrCounts = {};
    for (let i = this.attributes.length - 1; i >= 0; i--) {
      const a = this.attributes[i];
      if (a && (a._raceContrib || a._fromRaceTemplate)) {
        const baseId = (a.attributeId || a.id || "").replace(/_\d+_[a-z0-9]+$/, "").replace(/_\d+$/, "");
        handledAttrCounts[baseId] = (handledAttrCounts[baseId] || 0) + 1;
        if (!a._classContrib && (!a._manualLevel || a._manualLevel <= 0)) {
          this.attributes.splice(i, 1);
        } else {
          delete a._raceContrib;
          delete a._fromRaceTemplate;
          this._syncAttributeFromContribs(a);
          if (a.level <= 0) this.attributes.splice(i, 1);
        }
      }
    }
    if (tmpl && Array.isArray(tmpl.attributes)) {
      const remainingHandled = { ...handledAttrCounts };
      tmpl.attributes.forEach(attr => {
        if (attr.id === "weapon" || attr.attributeId === "weapon") return;
        const snap = this._prepareTemplateAttributeSnapshot(attr);
        if ((remainingHandled[snap.baseId] || 0) > 0) {
          remainingHandled[snap.baseId]--;
          return;
        }
        let idx = this.attributes.findIndex(a =>
          !a._fromClassTemplate &&
          (a.id === snap.baseId || a.attributeId === snap.baseId) &&
          (a.name || "") === snap.name &&
          (a.detail || "") === snap.detail
        );
        if (idx < 0) {
          idx = this.attributes.findIndex(a => !a._fromClassTemplate && (a.id === snap.baseId || a.attributeId === snap.baseId));
        }
        if (idx >= 0) {
          this.attributes[idx].level = (this.attributes[idx].level || 0) - snap.level;
          if (this.attributes[idx].level <= 0) {
            this.attributes.splice(idx, 1);
          } else if (activeClassTmpl && Array.isArray(activeClassTmpl.attributes)) {
            const clsAttr = activeClassTmpl.attributes.find(ca => (ca.attributeId || ca.id) === snap.baseId);
            if (clsAttr) {
              const clsSnap = this._prepareTemplateAttributeSnapshot(clsAttr);
              this.attributes[idx].name = clsSnap.name;
              if (clsSnap.detail) this.attributes[idx].detail = clsSnap.detail; else delete this.attributes[idx].detail;
              if (clsSnap.subTrait) this.attributes[idx].subTrait = clsSnap.subTrait;
              this.attributes[idx].customDesc = clsSnap.customDesc || "";
            }
          }
        }
      });
    }

    // 6. Remove Race Defects
    const handledDefectCounts = {};
    for (let i = this.defects.length - 1; i >= 0; i--) {
      const d = this.defects[i];
      if (d && (d._raceContrib || d._fromRaceTemplate)) {
        const baseId = (d.defectId || d.id || "").replace(/_\d+_[a-z0-9]+$/, "").replace(/_\d+$/, "");
        handledDefectCounts[baseId] = (handledDefectCounts[baseId] || 0) + 1;
        if (!d._classContrib && (!d._manualRank || d._manualRank <= 0)) {
          this.defects.splice(i, 1);
        } else {
          delete d._raceContrib;
          delete d._fromRaceTemplate;
          this._syncDefectFromContribs(d);
          if (d.rank <= 0) this.defects.splice(i, 1);
        }
      }
    }
    if (tmpl && Array.isArray(tmpl.defects)) {
      const remainingDefHandled = { ...handledDefectCounts };
      tmpl.defects.forEach(defect => {
        const snap = this._prepareTemplateDefectSnapshot(defect);
        const baseId = snap.baseId;
        if ((remainingDefHandled[baseId] || 0) > 0) {
          remainingDefHandled[baseId]--;
          return;
        }
        let idx = this.defects.findIndex(d => !d._fromClassTemplate && (d.id === baseId || d.defectId === baseId) && d.name === snap.name && (d.detail || "") === snap.detail);
        if (idx < 0) {
          idx = this.defects.findIndex(d => !d._fromClassTemplate && (d.id === baseId || d.defectId === baseId));
        }
        if (idx >= 0) {
          this.defects[idx].rank = (this.defects[idx].rank || 0) - snap.rank;
          if (this.defects[idx].rank <= 0) {
            this.defects.splice(idx, 1);
          }
        }
      });
    }

    if (Array.isArray(this.advancementLog)) {
      this.advancementLog = this.advancementLog.filter(entry => !entry || entry.action !== "Race Template Applied");
    }

    this._normalizeTemplateTraitIds();
    this.race = "";
    this.appliedRaceTemplateId = null;
    this.normalizeContainerAttributes();
    const derived = this.getDerived();
    this.currentHealth = derived.maxHealth;
    this.currentEnergy = derived.maxEnergy;
    this.updatedAt = new Date().toISOString();
    return true;
  }

  /**
   * Remove previously applied class template traits
   */
  removeClassTemplate() {
    const tmpl = this._resolveClassTemplate(this.appliedClassTemplateId || this.characterClass);
    const hasTaggedTraits = (this.attributes || []).some(a => a && (a._classContrib || a._fromClassTemplate || (a.id && a.id.startsWith("wpn_class_"))))
      || (this.defects || []).some(d => d && (d._classContrib || d._fromClassTemplate))
      || (this.skillGroups || []).some(s => s && (s._classContrib || s._fromClassTemplate))
      || (this.skills || []).some(s => s && (s._classContrib || s._fromClassTemplate))
      || (this.weapons || []).some(w => w && (w._fromClassTemplate || (w.id && w.id.startsWith("wpn_class_"))));

    if (!this.appliedClassTemplateId && !tmpl && !hasTaggedTraits && !this._classStatsContrib && !this._classGearContrib) {
      return false;
    }

    const activeRaceTmpl = this._resolveRaceTemplate(this.appliedRaceTemplateId || this.race);

    // 1. Revert Stat Adjustments
    const statsToSub = this._classStatsContrib || (tmpl && tmpl.stats) || null;
    if (statsToSub) {
      if (typeof statsToSub.body === "number") this.stats.body = Math.max(0, (this.stats.body || 0) - statsToSub.body);
      if (typeof statsToSub.mind === "number") this.stats.mind = Math.max(0, (this.stats.mind || 0) - statsToSub.mind);
      if (typeof statsToSub.soul === "number") this.stats.soul = Math.max(0, (this.stats.soul || 0) - statsToSub.soul);
    }
    this._classStatsContrib = null;

    // 2. Revert Concept if it came from the previous class
    if (this.concept && (this.concept === this._classConceptContrib || (tmpl && tmpl.concept && this.concept === tmpl.concept))) {
      this.concept = this._raceConceptContrib || (activeRaceTmpl && activeRaceTmpl.concept ? activeRaceTmpl.concept : "");
    }
    this._classConceptContrib = null;

    // 3. Remove Class Weapons
    const tmplWeaponNames = new Set((tmpl && Array.isArray(tmpl.weapons) ? tmpl.weapons : []).map(w => w.name));
    this.weapons = (this.weapons || []).filter(w => {
      if (!w) return false;
      if (w._fromClassTemplate || (w.id && w.id.startsWith("wpn_class_"))) return false;
      if (!w._fromRaceTemplate && !(w.id && w.id.startsWith("wpn_race_")) && tmplWeaponNames.has(w.name)) return false;
      return true;
    });
    this.attributes = (this.attributes || []).filter(a => {
      if (!a) return false;
      if (a.id && a.id.startsWith("wpn_class_")) return false;
      if (a._fromClassTemplate && (a.attributeId === "weapon" || a.id === "weapon")) return false;
      return true;
    });

    // 4. Remove Class Skill Groups & Individual Skills
    const handledSgIds = new Set();
    for (let i = this.skillGroups.length - 1; i >= 0; i--) {
      const sg = this.skillGroups[i];
      if (sg && (sg._classContrib || sg._fromClassTemplate)) {
        handledSgIds.add(sg.id);
        if (!sg._raceContrib && (!sg._manualLevel || sg._manualLevel <= 0)) {
          this.skillGroups.splice(i, 1);
        } else {
          delete sg._classContrib;
          delete sg._fromClassTemplate;
          sg.level = (sg._manualLevel || 0) + (sg._raceContrib ? (sg._raceContrib.level || 0) : 0);
          if (sg.level <= 0) this.skillGroups.splice(i, 1);
        }
      }
    }
    if (tmpl && Array.isArray(tmpl.skillGroups)) {
      tmpl.skillGroups.forEach(sg => {
        if (handledSgIds.has(sg.id)) return;
        const idx = this.skillGroups.findIndex(s => s.id === sg.id && !s._fromRaceTemplate);
        if (idx >= 0) {
          this.skillGroups[idx].level = (this.skillGroups[idx].level || 0) - (sg.level || 1);
          if (this.skillGroups[idx].level <= 0) this.skillGroups.splice(idx, 1);
        }
      });
    }

    const handledSkIds = new Set();
    for (let i = (this.skills || []).length - 1; i >= 0; i--) {
      const sk = this.skills[i];
      if (sk && (sk._classContrib || sk._fromClassTemplate)) {
        handledSkIds.add(sk.id);
        if (!sk._raceContrib && (!sk._manualLevel || sk._manualLevel <= 0)) {
          this.skills.splice(i, 1);
        } else {
          delete sk._classContrib;
          delete sk._fromClassTemplate;
          sk.level = (sk._manualLevel || 0) + (sk._raceContrib ? (sk._raceContrib.level || 0) : 0);
          if (sk.level <= 0) this.skills.splice(i, 1);
        }
      }
    }
    if (tmpl && Array.isArray(tmpl.skills)) {
      tmpl.skills.forEach(sk => {
        if (handledSkIds.has(sk.id)) return;
        const idx = this.skills.findIndex(s => s.id === sk.id && !s._fromRaceTemplate);
        if (idx >= 0) {
          this.skills[idx].level = (this.skills[idx].level || 0) - (sk.level || 1);
          if (this.skills[idx].level <= 0) this.skills.splice(idx, 1);
        }
      });
    }

    // 5. Remove Class Attributes
    const handledAttrCounts = {};
    for (let i = this.attributes.length - 1; i >= 0; i--) {
      const a = this.attributes[i];
      if (a && (a._classContrib || a._fromClassTemplate)) {
        const baseId = (a.attributeId || a.id || "").replace(/_\d+_[a-z0-9]+$/, "").replace(/_\d+$/, "");
        handledAttrCounts[baseId] = (handledAttrCounts[baseId] || 0) + 1;
        if (!a._raceContrib && (!a._manualLevel || a._manualLevel <= 0)) {
          this.attributes.splice(i, 1);
        } else {
          delete a._classContrib;
          delete a._fromClassTemplate;
          this._syncAttributeFromContribs(a);
          if (a.level <= 0) this.attributes.splice(i, 1);
        }
      }
    }
    if (tmpl && Array.isArray(tmpl.attributes)) {
      const remainingHandled = { ...handledAttrCounts };
      tmpl.attributes.forEach(attr => {
        if (attr.id === "weapon" || attr.attributeId === "weapon") return;
        const snap = this._prepareTemplateAttributeSnapshot(attr);
        if ((remainingHandled[snap.baseId] || 0) > 0) {
          remainingHandled[snap.baseId]--;
          return;
        }
        let idx = this.attributes.findIndex(a =>
          !a._fromRaceTemplate &&
          (a.id === snap.baseId || a.attributeId === snap.baseId) &&
          (a.name || "") === snap.name &&
          (a.detail || "") === snap.detail
        );
        if (idx < 0) {
          idx = this.attributes.findIndex(a => !a._fromRaceTemplate && (a.id === snap.baseId || a.attributeId === snap.baseId));
        }
        if (idx >= 0) {
          this.attributes[idx].level = (this.attributes[idx].level || 0) - snap.level;
          if (this.attributes[idx].level <= 0) {
            this.attributes.splice(idx, 1);
          } else if (activeRaceTmpl && Array.isArray(activeRaceTmpl.attributes)) {
            const raceAttr = activeRaceTmpl.attributes.find(ra => (ra.attributeId || ra.id) === snap.baseId);
            if (raceAttr) {
              const raceSnap = this._prepareTemplateAttributeSnapshot(raceAttr);
              this.attributes[idx].name = raceSnap.name;
              if (raceSnap.detail) this.attributes[idx].detail = raceSnap.detail; else delete this.attributes[idx].detail;
              if (raceSnap.subTrait) this.attributes[idx].subTrait = raceSnap.subTrait;
              this.attributes[idx].customDesc = raceSnap.customDesc || "";
            }
          }
        }
      });
    }

    // 6. Remove Class Defects
    const handledDefectCounts = {};
    for (let i = this.defects.length - 1; i >= 0; i--) {
      const d = this.defects[i];
      if (d && (d._classContrib || d._fromClassTemplate)) {
        const baseId = (d.defectId || d.id || "").replace(/_\d+_[a-z0-9]+$/, "").replace(/_\d+$/, "");
        handledDefectCounts[baseId] = (handledDefectCounts[baseId] || 0) + 1;
        if (!d._raceContrib && (!d._manualRank || d._manualRank <= 0)) {
          this.defects.splice(i, 1);
        } else {
          delete d._classContrib;
          delete d._fromClassTemplate;
          this._syncDefectFromContribs(d);
          if (d.rank <= 0) this.defects.splice(i, 1);
        }
      }
    }
    if (tmpl && Array.isArray(tmpl.defects)) {
      const remainingDefHandled = { ...handledDefectCounts };
      tmpl.defects.forEach(defect => {
        const snap = this._prepareTemplateDefectSnapshot(defect);
        const baseId = snap.baseId;
        if ((remainingDefHandled[baseId] || 0) > 0) {
          remainingDefHandled[baseId]--;
          return;
        }
        let idx = this.defects.findIndex(d => !d._fromRaceTemplate && (d.id === baseId || d.defectId === baseId) && d.name === snap.name && (d.detail || "") === snap.detail);
        if (idx < 0) {
          idx = this.defects.findIndex(d => !d._fromRaceTemplate && (d.id === baseId || d.defectId === baseId));
        }
        if (idx >= 0) {
          this.defects[idx].rank = (this.defects[idx].rank || 0) - snap.rank;
          if (this.defects[idx].rank <= 0) {
            this.defects.splice(idx, 1);
          }
        }
      });
    }

    // 7. Remove Class Gear
    const gearToRemove = this._classGearContrib || (tmpl && tmpl.gear) || "";
    if (gearToRemove && this.gear) {
      let updatedGear = this.gear.replace(gearToRemove, "");
      const gearItemsToRemove = new Set(gearToRemove.split(",").map(s => s.trim().toLowerCase()).filter(Boolean));
      const remainingGearItems = updatedGear
        .split(",")
        .map(s => s.trim())
        .filter(s => s && !gearItemsToRemove.has(s.toLowerCase()));
      this.gear = remainingGearItems.join(", ");
    }
    this._classGearContrib = null;

    if (Array.isArray(this.advancementLog)) {
      this.advancementLog = this.advancementLog.filter(entry => !entry || entry.action !== "Class Template Applied");
    }

    this._normalizeTemplateTraitIds();
    this.characterClass = "";
    this.appliedClassTemplateId = null;
    this.normalizeContainerAttributes();
    const derived = this.getDerived();
    this.currentHealth = derived.maxHealth;
    this.currentEnergy = derived.maxEnergy;
    this.updatedAt = new Date().toISOString();
    return true;
  }

  /**
   * Apply a Race Template package to the character
   */
  applyRaceTemplate(templateId, options = {}) {
    const tmpl = this._resolveRaceTemplate(templateId);
    if (!tmpl) return false;

    // Always clear any previously applied race choices before applying the selected race
    if (
      this.appliedRaceTemplateId ||
      this._resolveRaceTemplate(this.race) ||
      this._raceStatsContrib ||
      (this.attributes || []).some(a => a && (a._raceContrib || a._fromRaceTemplate || (a.id && a.id.startsWith("wpn_race_")))) ||
      (this.defects || []).some(d => d && (d._raceContrib || d._fromRaceTemplate))
    ) {
      this.removeRaceTemplate();
    }

    this.race = tmpl.name;
    this.appliedRaceTemplateId = tmpl.id;
    this._raceConceptContrib = tmpl.concept || null;
    if (tmpl.concept && !this.concept) {
      this.concept = tmpl.concept;
    }

    // Apply Stat Adjustments
    this._raceStatsContrib = {
      body: (tmpl.stats && typeof tmpl.stats.body === "number") ? tmpl.stats.body : 0,
      mind: (tmpl.stats && typeof tmpl.stats.mind === "number") ? tmpl.stats.mind : 0,
      soul: (tmpl.stats && typeof tmpl.stats.soul === "number") ? tmpl.stats.soul : 0
    };
    if (this._raceStatsContrib.body) this.stats.body = (this.stats.body || 0) + this._raceStatsContrib.body;
    if (this._raceStatsContrib.mind) this.stats.mind = (this.stats.mind || 0) + this._raceStatsContrib.mind;
    if (this._raceStatsContrib.soul) this.stats.soul = (this.stats.soul || 0) + this._raceStatsContrib.soul;

    // Apply Skill Groups & Individual Skills (if any)
    this._applyTemplateSkillGroups(tmpl, "race");
    this._applyTemplateSkills(tmpl, "race");

    // Apply Attributes (excluding direct weapons, which are handled below)
    this._applyTemplateAttributes(tmpl, "race");

    // Apply Defects
    this._applyTemplateDefects(tmpl, "race");

    // Apply Weapons
    if (Array.isArray(tmpl.weapons)) {
      tmpl.weapons.forEach((w, idx) => {
        const wpnId = `wpn_race_${tmpl.id}_${idx + 1}`;
        const lvl = parseInt(w.level, 10) || 1;
        const range = w.range || "Melee";
        const attackType = w.attackType || (range.toLowerCase().includes("melee") ? "melee" : "ranged");
        const wpnObj = {
          ...w,
          id: wpnId,
          level: lvl,
          range: range,
          attackType: attackType,
          _fromRaceTemplate: tmpl.id
        };
        this.weapons.push(wpnObj);

        this.attributes.push({
          id: wpnId,
          attributeId: "weapon",
          weaponId: wpnId,
          name: `Weapon (${w.name})`,
          level: lvl,
          costPerLevel: 2,
          customDesc: `${attackType === "melee" ? "Melee Attack" : "Ranged Attack"}, Range: ${range}`,
          enhancements: w.enhancements || "",
          limiters: w.limiters || "",
          _fromRaceTemplate: tmpl.id
        });
      });
    }

    this.normalizeContainerAttributes();

    const derived = this.getDerived();
    this.currentHealth = derived.maxHealth;
    this.currentEnergy = derived.maxEnergy;

    this.recordAdvancement("Race Template Applied", 0, `Applied race template: ${tmpl.name} (${tmpl.points} CP)`);
    this.updatedAt = new Date().toISOString();
    return true;
  }

  /**
   * Apply a Class Template package to the character
   */
  applyClassTemplate(templateId, options = {}) {
    const tmpl = this._resolveClassTemplate(templateId);
    if (!tmpl) return false;

    // Always clear any previously applied class choices before applying the selected class
    if (
      this.appliedClassTemplateId ||
      this._resolveClassTemplate(this.characterClass) ||
      this._classStatsContrib ||
      this._classGearContrib ||
      (this.attributes || []).some(a => a && (a._classContrib || a._fromClassTemplate || (a.id && a.id.startsWith("wpn_class_")))) ||
      (this.defects || []).some(d => d && (d._classContrib || d._fromClassTemplate)) ||
      (this.skillGroups || []).some(s => s && (s._classContrib || s._fromClassTemplate)) ||
      (this.skills || []).some(s => s && (s._classContrib || s._fromClassTemplate))
    ) {
      this.removeClassTemplate();
    }

    this.characterClass = tmpl.name;
    this.appliedClassTemplateId = tmpl.id;
    this._classConceptContrib = tmpl.concept || null;
    if (tmpl.concept && !this.concept) {
      this.concept = tmpl.concept;
    }

    // Apply Stat Adjustments
    this._classStatsContrib = {
      body: (tmpl.stats && typeof tmpl.stats.body === "number") ? tmpl.stats.body : 0,
      mind: (tmpl.stats && typeof tmpl.stats.mind === "number") ? tmpl.stats.mind : 0,
      soul: (tmpl.stats && typeof tmpl.stats.soul === "number") ? tmpl.stats.soul : 0
    };
    if (this._classStatsContrib.body) this.stats.body = (this.stats.body || 0) + this._classStatsContrib.body;
    if (this._classStatsContrib.mind) this.stats.mind = (this.stats.mind || 0) + this._classStatsContrib.mind;
    if (this._classStatsContrib.soul) this.stats.soul = (this.stats.soul || 0) + this._classStatsContrib.soul;

    // Apply Skill Groups & Individual Skills
    this._applyTemplateSkillGroups(tmpl, "class");
    this._applyTemplateSkills(tmpl, "class");

    // Apply Attributes (excluding direct weapons, which are handled below)
    this._applyTemplateAttributes(tmpl, "class");

    // Apply Defects
    this._applyTemplateDefects(tmpl, "class");

    // Apply Weapons
    if (Array.isArray(tmpl.weapons)) {
      tmpl.weapons.forEach((w, idx) => {
        const wpnId = `wpn_class_${tmpl.id}_${idx + 1}`;
        const lvl = parseInt(w.level, 10) || 1;
        const range = w.range || "Melee";
        const attackType = w.attackType || (range.toLowerCase().includes("melee") ? "melee" : "ranged");
        const wpnObj = {
          ...w,
          id: wpnId,
          level: lvl,
          range: range,
          attackType: attackType,
          _fromClassTemplate: tmpl.id
        };
        this.weapons.push(wpnObj);

        this.attributes.push({
          id: wpnId,
          attributeId: "weapon",
          weaponId: wpnId,
          name: `Weapon (${w.name})`,
          level: lvl,
          costPerLevel: 2,
          customDesc: `${attackType === "melee" ? "Melee Attack" : "Ranged Attack"}, Range: ${range}`,
          enhancements: w.enhancements || "",
          limiters: w.limiters || "",
          _fromClassTemplate: tmpl.id
        });
      });
    }

    // Apply Gear
    if (tmpl.gear) {
      this._classGearContrib = tmpl.gear;
      if (this.gear && this.gear.trim()) {
        this.gear = `${this.gear.trim()}, ${tmpl.gear}`;
      } else {
        this.gear = tmpl.gear;
      }
    }

    this.normalizeContainerAttributes();

    const derived = this.getDerived();
    this.currentHealth = derived.maxHealth;
    this.currentEnergy = derived.maxEnergy;

    this.recordAdvancement("Class Template Applied", 0, `Applied class template: ${tmpl.name} (${tmpl.points} CP)`);
    this.updatedAt = new Date().toISOString();
    return true;
  }
}

BESM4ECharacter.getTraitSortKey = getTraitSortKey;
BESM4ECharacter.compareTraitsAlphabetically = compareTraitsAlphabetically;

// Backwards compatibility alias
const TriStatCharacter = BESM4ECharacter;

if (typeof module !== "undefined" && module.exports) {
  module.exports = BESM4ECharacter;
  global.BESM4ECharacter = BESM4ECharacter;
  global.TriStatCharacter = BESM4ECharacter;
}

