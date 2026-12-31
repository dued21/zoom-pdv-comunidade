import SwiftUI
import WebKit
import LocalAuthentication
import UserNotifications

@main struct ZoomPDV: App {
    @UIApplicationDelegateAdaptor(Notifications.self) var notifications
    var body: some Scene { WindowGroup { Home().environmentObject(notifications) } }
}

final class Notifications: NSObject, UIApplicationDelegate, ObservableObject, UNUserNotificationCenterDelegate {
    @Published var token = ""
    @Published var message = ""
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey:Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }
    func enable() {
        UNUserNotificationCenter.current().requestAuthorization(options:[.alert,.sound]) { ok,_ in
            DispatchQueue.main.async {
                if ok { UIApplication.shared.registerForRemoteNotifications() }
                else { self.message = "Permita notificações nos Ajustes do iPhone." }
            }
        }
    }
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken data: Data) {
        token = data.map { String(format:"%02x",$0) }.joined()
    }
    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        message = "Esta assinatura não habilitou o push da Apple. Use os alertas pelo Safari."
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions)->Void) {
        completionHandler([.banner,.sound])
    }
}

struct Home: View {
    @EnvironmentObject var push: Notifications
    @Environment(\.scenePhase) var phase
    @AppStorage("origin") var origin = ""
    @State var input = ""
    @State var unlocked = false
    @State var failed = false
    @State var editing = false
    @State var browser = WKWebView()
    @State var authenticating = false
    func unlock() {
        guard !authenticating else {return}
        authenticating = true
        LAContext().evaluatePolicy(.deviceOwnerAuthentication, localizedReason:"Abrir a loja") { ok,_ in
            DispatchQueue.main.async {
                authenticating=false
                unlocked=ok
                if !ok {push.message="Desbloqueie com Face ID ou código do iPhone."}
            }
        }
    }
    func connect() {
        var text=input.trimmingCharacters(in:.whitespacesAndNewlines).lowercased()
        if !text.hasPrefix("https://") {text="https://"+text}
        guard let url=URL(string:text),let host=url.host,host.hasSuffix(".ts.net"),
              url.user==nil,url.password==nil,url.query==nil,url.fragment==nil,
              url.path.isEmpty || url.path=="/" else {
            push.message="Digite o endereço privado .ts.net da loja, sem chave ou senha."
            return
        }
        origin="https://"+host+":"+String(url.port ?? 9443)
        push.token=""
        editing=false
        failed=false
    }
    var body: some View {
        ZStack {
            Color(.systemBackground).ignoresSafeArea()
            if let url=URL(string:origin), !origin.isEmpty, !editing, unlocked {
                VStack(spacing:0) {
                    HStack {
                        Button {input=origin;editing=true} label:{Label("Loja",systemImage:"building.2")}
                        Spacer()
                        Button {push.enable()} label:{Image(systemName:"bell.badge")}.accessibilityLabel("Ativar avisos")
                        Button {unlocked=false} label:{Image(systemName:"lock")}.accessibilityLabel("Bloquear")
                    }.buttonStyle(.bordered).padding(.horizontal).padding(.vertical,4)
                    if failed {
                        VStack(spacing:16) {
                            Text("Sem conexão com a loja").font(.headline)
                            Text("Confira o Tailscale e o PC principal.").foregroundStyle(.secondary)
                            Button("Tentar novamente"){failed=false; browser.load(URLRequest(url:url))}.buttonStyle(.borderedProminent)
                        }.frame(maxHeight:.infinity)
                    } else {
                        StoreView(web:browser,url:url,failed:$failed,token:$push.token,message:$push.message)
                    }
                }
            } else {
                VStack(spacing:20) {
                    Image(systemName:"bag.fill").font(.system(size:48)).foregroundStyle(.blue)
                    Text("Zoom PDV").font(.largeTitle.bold())
                    if !unlocked {
                        Button("Desbloquear",action:unlock).buttonStyle(.borderedProminent)
                    } else {
                        Text("Conecte o Tailscale e informe o endereço privado da loja.").foregroundStyle(.secondary)
                        TextField("servidor.rede.ts.net",text:$input).textContentType(.URL).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled().textFieldStyle(.roundedBorder)
                        Button("Conectar",action:connect).buttonStyle(.borderedProminent)
                        if !origin.isEmpty {Button("Voltar"){editing=false}}
                    }
                }.padding(28).multilineTextAlignment(.center)
            }
            if phase != .active {Color(.systemBackground).ignoresSafeArea()}
        }.onChange(of:phase){ state in if state == .background {unlocked=false} }
        .alert("Zoom PDV",isPresented:Binding(get:{!push.message.isEmpty},set:{if !$0 {push.message=""}})){Button("OK"){push.message=""}} message:{Text(push.message)}
    }
}

struct StoreView: UIViewRepresentable {
    let web:WKWebView
    let url:URL
    @Binding var failed:Bool
    @Binding var token:String
    @Binding var message:String
    func makeCoordinator()->Delegate {Delegate(self)}
    func makeUIView(context:Context)->WKWebView {
        web.navigationDelegate=context.coordinator
        if web.url?.host != url.host || web.url?.port != url.port {web.load(URLRequest(url:url))}
        return web
    }
    func updateUIView(_ view:WKWebView,context:Context) {
        guard !token.isEmpty,view.url?.host==url.host,view.url?.port==url.port,!context.coordinator.busy else{return}
        context.coordinator.busy=true
        view.callAsyncJavaScript("const r=await fetch('/iphone/apns',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})});return r.ok",arguments:["token":token],in:nil,in:.page){ result in
            token=""
            context.coordinator.busy=false
            if case .success(let value)=result,value as? Bool == true {message="Avisos de venda ativados."}
            else {message="Confira o vínculo e a configuração APNs do servidor. Você também pode ativar os avisos pelo Safari."}
        }
    }
    @MainActor final class Delegate:NSObject,WKNavigationDelegate {
        let store:StoreView
        var busy=false
        init(_ store:StoreView){self.store=store}
        func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void) {
            let u=action.request.url
            decisionHandler(u?.scheme=="https" && u?.host==store.url.host && u?.port==store.url.port ? .allow:.cancel)
        }
        func webView(_ webView:WKWebView,didFailProvisionalNavigation navigation:WKNavigation!,withError error:Error) {
            if (error as NSError).code != NSURLErrorCancelled {store.failed=true}
        }
    }
}
