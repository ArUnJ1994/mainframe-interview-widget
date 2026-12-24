// MainframePrepWidget.swift
// iOS 17+ Interactive WidgetKit Implementation (Xcode)
//
// Add to a Widget Extension target in Xcode, enable App Groups
// (e.g. "group.com.yourname.mainframeprep"), and bundle
// "mainframe_questions.json" in BOTH the app & widget targets.

import SwiftUI
import WidgetKit
import AppIntents

// MARK: - Data Model

struct PrepCard: Codable, Identifiable, Hashable {
    let id: Int
    let type: String         // "qa" or "dyk"
    let firmStyle: String    // "Deloitte", "KPMG", "EY"
    let topic: String
    let difficulty: String
    let addedDate: String?   // ISO YYYY-MM-DD for highlighting brand-new daily cards
    let didYouKnow: String
    let question: String
    let answer: String
    let followUp: String
}

enum WidgetMode: String, AppEnum {
    case mixed = "Mixed"
    case qaOnly = "Interview Q&A"
    case dykOnly = "Did You Know?"
    case deloitte = "Deloitte Style"
    case kpmg = "KPMG Style"
    case ey = "EY Style"

    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Widget Mode"
    static var caseDisplayRepresentations: [WidgetMode: DisplayRepresentation] = [
        .mixed: "Mixed (Q&A + DYK)",
        .qaOnly: "Interview Q&A",
        .dykOnly: "Did You Know?",
        .deloitte: "Deloitte Style",
        .kpmg: "KPMG Style",
        .ey: "EY Style"
    ]
}

// MARK: - Shared State Store & Daily Feed Sync (App Group)

enum PrepStore {
    static let appGroupID = "group.com.yourname.mainframeprep"

    // Paste your GitHub Raw JSON URL (updated daily by GitHub Actions) or Gist Raw URL:
    // e.g. "https://raw.githubusercontent.com/<you>/<repo>/main/mainframe_questions.json"
    static let remoteFeedURL = "https://raw.githubusercontent.com/ArUnJ1994/mainframe-interview-widget/main/mainframe_questions.json"
    static let syncIntervalSeconds: TimeInterval = 24 * 60 * 60

    private static let cursorKey = "prep_cursor"
    private static let revealKey = "prep_show_answer"
    private static let masteredKey = "prep_mastered_ids"
    private static let seenKey = "prep_seen_ids"
    private static let lastSyncKey = "prep_last_sync"
    private static let etagKey = "prep_feed_etag"

    static var defaults: UserDefaults {
        UserDefaults(suiteName: appGroupID) ?? .standard
    }

    private static var cacheURL: URL? {
        FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: appGroupID)?
            .appendingPathComponent("mainframe_deck_cache.json")
    }

    static var cursor: Int {
        get { defaults.integer(forKey: cursorKey) }
        set { defaults.set(newValue, forKey: cursorKey) }
    }

    static var showAnswer: Bool {
        get { defaults.bool(forKey: revealKey) }
        set { defaults.set(newValue, forKey: revealKey) }
    }

    static var masteredIDs: Set<Int> {
        get { Set(defaults.array(forKey: masteredKey) as? [Int] ?? []) }
        set { defaults.set(Array(newValue), forKey: masteredKey) }
    }

    static var seenIDs: Set<Int> {
        get { Set(defaults.array(forKey: seenKey) as? [Int] ?? []) }
        set { defaults.set(Array(newValue), forKey: seenKey) }
    }

    static func isCardNew(_ card: PrepCard) -> Bool {
        guard let dateStr = card.addedDate else { return false }
        let fmt = DateFormatter()
        fmt.calendar = Calendar(identifier: .gregorian)
        fmt.timeZone = TimeZone(identifier: "UTC")
        fmt.dateFormat = "yyyy-MM-dd"
        guard let added = fmt.date(from: dateStr) else { return false }
        let ageDays = Date().timeIntervalSince(added) / 86_400
        return ageDays <= 2 && !seenIDs.contains(card.id)
    }

    private static func mergeDecks(base: [PrepCard], remote: [PrepCard]) -> [PrepCard] {
        var byID: [Int: PrepCard] = [:]
        for card in base { byID[card.id] = card }
        for card in remote { byID[card.id] = card }
        return byID.values.sorted { $0.id < $1.id }
    }

    static func loadBundledDeck() -> [PrepCard] {
        guard let url = Bundle.main.url(forResource: "mainframe_questions", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let cards = try? JSONDecoder().decode([PrepCard].self, from: data),
              !cards.isEmpty else {
            return [fallbackCard]
        }
        return cards
    }

    static func loadDeck() -> [PrepCard] {
        let bundled = loadBundledDeck()
        guard let cache = cacheURL,
              let data = try? Data(contentsOf: cache),
              let cached = try? JSONDecoder().decode([PrepCard].self, from: data),
              !cached.isEmpty else {
            return bundled
        }
        return mergeDecks(base: bundled, remote: cached)
    }

    /// Fetches newer Q&A once every 24h using ETag caching; falls back silently offline.
    @discardableResult
    static func syncRemoteDeckIfNeeded(force: Bool = false) async -> Bool {
        guard !remoteFeedURL.isEmpty, let url = URL(string: remoteFeedURL) else { return false }
        let lastSync = defaults.double(forKey: lastSyncKey)
        if !force && (Date().timeIntervalSince1970 - lastSync) < syncIntervalSeconds {
            return false
        }

        var request = URLRequest(url: url, timeoutInterval: 8)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if !force, let etag = defaults.string(forKey: etagKey), !etag.isEmpty {
            request.setValue(etag, forHTTPHeaderField: "If-None-Match")
        }

        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            guard let http = response as? HTTPURLResponse else { return false }
            if http.statusCode == 304 {
                defaults.set(Date().timeIntervalSince1970, forKey: lastSyncKey)
                return false
            }
            guard (200...299).contains(http.statusCode) else { return false }
            let remoteCards = try JSONDecoder().decode([PrepCard].self, from: data)
            guard !remoteCards.isEmpty else { return false }

            let merged = mergeDecks(base: loadBundledDeck(), remote: remoteCards)
            if let cache = cacheURL, let encoded = try? JSONEncoder().encode(merged) {
                try? encoded.write(to: cache, options: .atomic)
            }
            if let newEtag = http.value(forHTTPHeaderField: "ETag") {
                defaults.set(newEtag, forKey: etagKey)
            }
            defaults.set(Date().timeIntervalSince1970, forKey: lastSyncKey)
            return true
        } catch {
            return false
        }
    }

    static func pickCard(mode: WidgetMode) -> PrepCard {
        let all = loadDeck()
        let filtered: [PrepCard]
        switch mode {
        case .mixed:    filtered = all
        case .qaOnly:   filtered = all.filter { $0.type == "qa" }
        case .dykOnly:  filtered = all
        case .deloitte: filtered = all.filter { $0.firmStyle == "Deloitte" }
        case .kpmg:     filtered = all.filter { $0.firmStyle == "KPMG" }
        case .ey:       filtered = all.filter { $0.firmStyle == "EY" }
        }
        let pool = filtered.isEmpty ? all : filtered
        let mastered = masteredIDs

        // Prioritize newest unseen card added within the last 48h
        if cursor == 0,
           let newest = pool
            .filter({ isCardNew($0) && !mastered.contains($0.id) })
            .sorted(by: { $0.id > $1.id })
            .first {
            return newest
        }

        let unmastered = pool.filter { !mastered.contains($0.id) }
        let active = unmastered.isEmpty ? pool : unmastered
        let day = Calendar.current.ordinality(of: .day, in: .year, for: .now) ?? 1
        let idx = abs(day + cursor) % active.count
        return active[idx]
    }

    static let fallbackCard = PrepCard(
        id: 1,
        type: "qa",
        firmStyle: "Deloitte",
        topic: "DB2 Performance",
        difficulty: "9+ YoE Lead",
        addedDate: "2026-12-24",
        didYouKnow: "CURRENTDATA(NO) with ISOLATION(CS) allows DB2 lock avoidance on committed rows, often trimming locking CPU by 15–30%.",
        question: "A 400M-row DB2 payment batch jumped from 18 min to 2h10m after a minor release. Walk through your exact triage.",
        answer: "1) SMF 101 Class 1/2/3 deltas. 2) PLAN_TABLE access path flip & stale RUNSTATS. 3) Bufferpool/GBP hit ratio. 4) Immediate SWITCH(PREVIOUS) or APREUSE. 5) CI EXPLAIN regression gates.",
        followUp: "SWITCH(PREVIOUS) vs RUNSTATS during a live SLA breach?"
    )
}

// MARK: - Interactive App Intents (iOS 17+)

struct ToggleAnswerIntent: AppIntent {
    static var title: LocalizedStringResource = "Reveal or Hide Answer"

    func perform() async throws -> some IntentResult {
        PrepStore.showAnswer.toggle()
        return .result()
    }
}

struct NextCardIntent: AppIntent {
    static var title: LocalizedStringResource = "Next Mainframe Card"

    func perform() async throws -> some IntentResult {
        PrepStore.cursor += 1
        PrepStore.showAnswer = false
        return .result()
    }
}

struct RefreshFeedIntent: AppIntent {
    static var title: LocalizedStringResource = "Sync Latest Q&A Feed"

    func perform() async throws -> some IntentResult {
        _ = await PrepStore.syncRemoteDeckIfNeeded(force: true)
        PrepStore.cursor = 0
        PrepStore.showAnswer = false
        return .result()
    }
}

struct ToggleMasteredIntent: AppIntent {
    static var title: LocalizedStringResource = "Toggle Mastered Status"

    @Parameter(title: "Card ID")
    var cardID: Int

    init() {}
    init(cardID: Int) { self.cardID = cardID }

    func perform() async throws -> some IntentResult {
        var set = PrepStore.masteredIDs
        if set.contains(cardID) { set.remove(cardID) } else { set.insert(cardID) }
        PrepStore.masteredIDs = set
        var seen = PrepStore.seenIDs
        seen.insert(cardID)
        PrepStore.seenIDs = seen
        return .result()
    }
}

// MARK: - Configurable Widget Intent

struct MainframeWidgetConfig: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Mainframe Prep Settings"
    static var description = IntentDescription("Choose Big-4 style or Did You Know? mode.")

    @Parameter(title: "Mode", default: .mixed)
    var mode: WidgetMode
}

// MARK: - Timeline Entry & Provider

struct PrepEntry: TimelineEntry {
    let date: Date
    let card: PrepCard
    let mode: WidgetMode
    let showAnswer: Bool
    let isNew: Bool
    let isMastered: Bool
    let masteredCount: Int
    let totalCount: Int
}

struct PrepProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> PrepEntry {
        makeEntry(mode: .mixed)
    }

    func snapshot(for configuration: MainframeWidgetConfig, in context: Context) async -> PrepEntry {
        makeEntry(mode: configuration.mode)
    }

    func timeline(for configuration: MainframeWidgetConfig, in context: Context) async -> Timeline<PrepEntry> {
        // Automatically check remote JSON feed once every 24 hours (with ETag cache)
        _ = await PrepStore.syncRemoteDeckIfNeeded()

        let entry = makeEntry(mode: configuration.mode)
        // Re-check every 6 hours so new daily morning drops appear quickly
        let nextRefresh = Calendar.current.date(byAdding: .hour, value: 6, to: .now)
            ?? .now.addingTimeInterval(21_600)
        return Timeline(entries: [entry], policy: .after(nextRefresh))
    }

    private func makeEntry(mode: WidgetMode) -> PrepEntry {
        let card = PrepStore.pickCard(mode: mode)
        let mastered = PrepStore.masteredIDs
        let total = PrepStore.loadDeck().count
        return PrepEntry(
            date: .now,
            card: card,
            mode: mode,
            showAnswer: PrepStore.showAnswer,
            isNew: PrepStore.isCardNew(card),
            isMastered: mastered.contains(card.id),
            masteredCount: mastered.count,
            totalCount: total
        )
    }
}

// MARK: - Widget View

struct MainframePrepWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: PrepEntry

    private var firmColor: Color {
        switch entry.card.firmStyle {
        case "Deloitte": return Color(red: 0.53, green: 0.74, blue: 0.15)
        case "KPMG":     return Color(red: 0.00, green: 0.37, blue: 0.72)
        default:         return Color(red: 0.85, green: 0.67, blue: 0.00)
        }
    }

    private var isDYKMode: Bool { entry.mode == .dykOnly }

    var body: some View {
        switch family {
        case .accessoryInline:
            Text("MF \(entry.card.firmStyle): \(entry.card.topic)")
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 2) {
                Text(isDYKMode ? "DYK · \(entry.card.topic)" : "\(entry.card.firmStyle) · \(entry.card.topic)")
                    .font(.caption2.bold())
                    .foregroundStyle(.secondary)
                Text(isDYKMode ? entry.card.didYouKnow : entry.card.question)
                    .font(.caption2)
                    .lineLimit(3)
            }
        case .systemSmall:
            smallView
        case .systemMedium:
            mediumView
        default:
            largeView
        }
    }

    private var smallView: some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack {
                Text(isDYKMode ? "DID YOU KNOW?" : entry.card.firmStyle.uppercased())
                    .font(.system(size: 9, weight: .heavy))
                    .foregroundStyle(isDYKMode ? .orange : firmColor)
                Spacer()
                Text("#\(entry.card.id)")
                    .font(.system(size: 9, weight: .semibold, design: .monospaced))
                    .foregroundStyle(.secondary)
            }
            Text(entry.card.topic)
                .font(.caption2.bold())
                .foregroundStyle(.blue)
                .lineLimit(1)
            Text(isDYKMode ? entry.card.didYouKnow : entry.card.question)
                .font(.system(size: 11.5, weight: .medium))
                .lineLimit(5)
            Spacer(minLength: 0)
            HStack {
                Button(intent: NextCardIntent()) {
                    Label("Next", systemImage: "arrow.right.circle.fill")
                        .font(.system(size: 9.5, weight: .semibold))
                }
                .buttonStyle(.plain)
                .foregroundStyle(.blue)
                Spacer()
                Text("\(entry.masteredCount)/\(entry.totalCount)")
                    .font(.system(size: 9, design: .monospaced))
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var mediumView: some View {
        VStack(alignment: .leading, spacing: 6) {
            headerBar
            if isDYKMode {
                Text("💡 \(entry.card.didYouKnow)")
                    .font(.subheadline.weight(.medium))
                    .lineLimit(4)
            } else {
                Text(entry.showAnswer ? entry.card.answer : entry.card.question)
                    .font(entry.showAnswer ? .caption : .subheadline.weight(.semibold))
                    .lineLimit(entry.showAnswer ? 5 : 3)
            }
            Spacer(minLength: 0)
            actionBar
        }
    }

    private var largeView: some View {
        VStack(alignment: .leading, spacing: 8) {
            headerBar
            Text("QUESTION")
                .font(.system(size: 9, weight: .heavy))
                .foregroundStyle(firmColor)
            Text(entry.card.question)
                .font(.subheadline.weight(.semibold))
                .lineLimit(4)

            Divider()

            Text(entry.showAnswer ? "9-YoE ARCHITECT ANSWER" : "DID YOU KNOW?")
                .font(.system(size: 9, weight: .heavy))
                .foregroundStyle(entry.showAnswer ? .green : .orange)
            Text(entry.showAnswer ? entry.card.answer : entry.card.didYouKnow)
                .font(.caption)
                .lineLimit(entry.showAnswer ? 8 : 4)

            if entry.showAnswer {
                Text("Follow-up: \(entry.card.followUp)")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
            }

            Spacer(minLength: 0)
            actionBar
        }
    }

    private var headerBar: some View {
        HStack(spacing: 6) {
            Text("\(entry.card.firmStyle) · \(entry.card.difficulty)")
                .font(.system(size: 10, weight: .bold))
                .padding(.horizontal, 6)
                .padding(.vertical, 2)
                .background(firmColor.opacity(0.18), in: RoundedRectangle(cornerRadius: 5))
            Text(entry.card.topic)
                .font(.caption2.bold())
                .foregroundStyle(.secondary)
                .lineLimit(1)
            Spacer()
            if entry.isNew {
                Text("NEW")
                    .font(.system(size: 8.5, weight: .heavy))
                    .padding(.horizontal, 5)
                    .padding(.vertical, 1.5)
                    .background(.green, in: RoundedRectangle(cornerRadius: 4))
                    .foregroundStyle(.white)
            }
            Text("\(entry.masteredCount)/\(entry.totalCount) ✓")
                .font(.system(size: 10, weight: .semibold, design: .monospaced))
                .foregroundStyle(.secondary)
        }
    }

    private var actionBar: some View {
        HStack(spacing: 8) {
            if !isDYKMode {
                Button(intent: ToggleAnswerIntent()) {
                    Label(entry.showAnswer ? "Question" : "Answer",
                          systemImage: entry.showAnswer ? "questionmark.circle" : "lightbulb.fill")
                        .font(.caption2.bold())
                }
                .buttonStyle(.borderedProminent)
                .tint(entry.showAnswer ? .secondary : .blue)
            }
            Button(intent: ToggleMasteredIntent(cardID: entry.card.id)) {
                Image(systemName: entry.isMastered ? "checkmark.seal.fill" : "checkmark.seal")
                    .font(.caption.bold())
            }
            .buttonStyle(.bordered)
            .tint(entry.isMastered ? .green : .secondary)

            Button(intent: RefreshFeedIntent()) {
                Image(systemName: "arrow.triangle.2.circlepath")
                    .font(.caption2.bold())
            }
            .buttonStyle(.bordered)
            .tint(.secondary)

            Spacer()

            Button(intent: NextCardIntent()) {
                Label("Next", systemImage: "arrow.right")
                    .font(.caption2.bold())
            }
            .buttonStyle(.bordered)
        }
    }
}

// MARK: - Widget Entrypoint

@main
struct MainframePrepWidget: Widget {
    let kind = "MainframePrepWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: kind,
            intent: MainframeWidgetConfig.self,
            provider: PrepProvider()
        ) { entry in
            MainframePrepWidgetView(entry: entry)
                .containerBackground(for: .widget) {
                    LinearGradient(
                        colors: [Color(.systemBackground), Color(.secondarySystemBackground)],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                }
        }
        .configurationDisplayName("Mainframe Prep")
        .description("Daily Big-4 (Deloitte, KPMG, EY) 9-YoE Mainframe Q&A and Did You Know? cards.")
        .supportedFamilies([
            .systemSmall, .systemMedium, .systemLarge,
            .accessoryRectangular, .accessoryInline
        ])
    }
}
