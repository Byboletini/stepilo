import StoreKit
import SwiftUI

struct HirloApplePurchaseOptions: Decodable {
    let accountToken: UUID?
    let productIds: [String]
    let canPurchase: Bool
    let manage: Bool
}

struct HirloApplePurchaseResult: Decodable {
    let status: String
    let environment: String
}

enum HirloPurchaseError: Error { case signIn, unavailable }

struct HirloSubscriptionView: View {
    let loadOptions: @MainActor () async throws -> HirloApplePurchaseOptions
    let syncPurchase: @MainActor (StoreKit.Transaction) async throws -> HirloApplePurchaseResult
    let signIn: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var options: HirloApplePurchaseOptions?
    @State private var products: [Product] = []
    @State private var busy = false
    @State private var loading = true
    @State private var needsSignIn = false
    @State private var message: LocalizedStringKey?

    var body: some View {
        NavigationStack {
            List {
                if loading {
                    ProgressView("Loading subscriptions")
                } else if needsSignIn {
                    Button("Sign in to Hirlo", action: signIn)
                } else if let options, options.canPurchase, !products.isEmpty {
                    ForEach(products) { product in
                        HStack(alignment: .top) {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(product.displayName).font(.headline)
                                Text(product.description).font(.subheadline).foregroundStyle(.secondary)
                                if product.subscription?.subscriptionPeriod.unit == .year {
                                    Text("Billed yearly").font(.caption)
                                } else if product.subscription?.subscriptionPeriod.unit == .month {
                                    Text("Billed monthly").font(.caption)
                                }
                            }
                            Spacer()
                            Button(product.displayPrice) { Task { await purchase(product) } }
                                .buttonStyle(.borderedProminent)
                                .accessibilityLabel(Text("Subscribe to \(product.displayName) for \(product.displayPrice)"))
                        }
                        .disabled(busy)
                    }
                    Text("Subscriptions renew automatically. Manage or cancel your subscription in your Apple account.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                } else if options?.accountToken != nil, options?.canPurchase == false {
                    Text("You already have a subscription from the Hirlo website.")
                } else if message == nil {
                    Text("Apple subscriptions are currently unavailable.")
                }

                if let message { Text(message).accessibilityAddTraits(.updatesFrequently) }

                if options?.accountToken != nil {
                    Section {
                        Button("Restore purchases") { Task { await restore() } }.disabled(busy)
                        if options?.manage == true {
                            Link("Manage Apple subscriptions", destination: URL(string: "https://apps.apple.com/account/subscriptions")!)
                        }
                    }
                }
                Section {
                    Link("Privacy policy", destination: URL(string: "https://hirlo.work/privacy")!)
                    Link("Terms of use", destination: URL(string: "https://www.apple.com/legal/internet-services/itunes/dev/stdeula/")!)
                }
            }
            .navigationTitle("Subscriptions")
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .task { await load() }
        }
    }

    private func load() async {
        defer { loading = false }
        do {
            let terms = try await loadOptions()
            options = terms
            guard let token = terms.accountToken else { return }
            for await item in StoreKit.Transaction.unfinished {
                guard case .verified(let transaction) = item, transaction.appAccountToken == token,
                      terms.productIds.contains(transaction.productID) else { continue }
                _ = try? await syncPurchase(transaction)
            }
            if terms.canPurchase {
                let catalog = try await Product.products(for: terms.productIds)
                products = terms.productIds.compactMap { id in
                    catalog.first { $0.id == id && $0.type == .autoRenewable }
                }
            }
        } catch HirloPurchaseError.signIn {
            needsSignIn = true
        } catch {
            message = "Apple subscriptions could not be loaded. Try again."
        }
    }

    private func purchase(_ product: Product) async {
        guard !busy else { return }
        busy = true
        message = nil
        defer { busy = false }
        do {
            let terms = try await loadOptions()
            guard terms.canPurchase, let token = terms.accountToken, terms.productIds.contains(product.id) else {
                options = terms
                message = "This subscription is no longer available to this account."
                return
            }
            switch try await product.purchase(options: [.appAccountToken(token)]) {
            case .success(.verified(let transaction)):
                do {
                    let status = try await syncPurchase(transaction)
                    options = try await loadOptions()
                    if status.status != "active" { message = "Apple has not activated the subscription yet." }
                    else if status.environment == "Sandbox" { message = "Your test purchase has been confirmed." }
                    else { message = "Your purchase has been confirmed." }
                } catch {
                    message = "Apple processed the purchase. Choose Restore purchases to finish linking it to Hirlo."
                }
            case .pending:
                message = "The purchase is awaiting approval."
            case .userCancelled:
                break
            case .success(.unverified):
                message = "The purchase could not be verified."
            @unknown default:
                message = "The purchase could not be verified."
            }
        } catch HirloPurchaseError.signIn {
            needsSignIn = true
        } catch {
            message = "The purchase could not be started. Try again."
        }
    }

    private func restore() async {
        guard !busy else { return }
        busy = true
        message = nil
        defer { busy = false }
        do {
            let terms = try await loadOptions()
            guard let token = terms.accountToken else { throw HirloPurchaseError.unavailable }
            try await AppStore.sync()
            var restored = false
            for await result in StoreKit.Transaction.currentEntitlements {
                guard case .verified(let transaction) = result, transaction.appAccountToken == token,
                      terms.productIds.contains(transaction.productID) else { continue }
                let status = try await syncPurchase(transaction)
                if status.status == "active" { restored = true }
            }
            options = try await loadOptions()
            message = restored ? "Your purchases have been restored." : "There were no Apple purchases to restore for this Hirlo account."
        } catch HirloPurchaseError.signIn {
            needsSignIn = true
        } catch {
            message = "Purchases could not be restored. Try again."
        }
    }
}
