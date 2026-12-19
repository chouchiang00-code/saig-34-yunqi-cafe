using System;
using System.Text;
using System.IO;
using System.Linq;
using System.Drawing;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Text.RegularExpressions;

[assembly: System.Reflection.AssemblyTitle("云栖咖啡 · 语音反馈版")]
[assembly: System.Reflection.AssemblyVersion("3.3.0.0")]
[assembly: System.Reflection.AssemblyFileVersion("3.3.0.0")]
[assembly: System.Reflection.AssemblyInformationalVersion(Project.Release)]

sealed class Project{
 public const string Release="3.3.0";
 public string folder, name, label, ident, id, main, url, pin;
 public int port;
 public Process owned;
 public bool voice;
 public bool Running { get {try{return owned!=null&&!owned.HasExited;}catch{return false;}} }
 public string Link {get{return url+((id=="34"&&voice)?"#staff":"");}}
 public Project(string code,string at){
  folder=at;id=code;main=id=="32"?"guest.mjs":"app.mjs";
  voice=code=="34" && File.Exists(Path.Combine(at,"web","index.html")) && File.ReadAllText(Path.Combine(at,"web","index.html")).Contains("mic-toggle");
  if(code=="32"){port=8032;name="巴公房子";label="中英文住客助手";ident="Hotel Banov Townscape Wuhan";}
  if(code=="33"){port=8033;name="Mark印";label="楚韵时间胶囊";ident="楚韵时间胶囊";}
  if(code=="34"){port=voice?9036:8034;name="云栖咖啡";label=voice?"语音反馈版 "+Release:"远程上岗与排班";ident="云栖咖啡";}
 }
 public static List<Project> Find(string root){
  string[] ids={"32","33","34"};
  var list=new List<Project>();
  if(File.Exists(Path.Combine(root,"server.mjs"))){
   var index=File.ReadAllText(Path.Combine(root,"web","index.html"));
   var id=index.Contains("Hotel Banov")?"32":index.Contains("楚韵时间胶囊")?"33":index.Contains("云栖咖啡")?"34":null;
   if(id!=null)list.Add(new Project(id,root));
   return list;
  }
  if(Directory.Exists(Path.Combine(root,"SAIG_32_33_34")))root=Path.Combine(root,"SAIG_32_33_34");
  string[] dirs={"32_巴公房子中英文住客助手","33_Mark印时间胶囊","34_助残机器人咖啡厅远程上岗排班"};
  for(int i=0;i<ids.Length;i++){
   string path=Path.Combine(root,dirs[i]);
   string upgrade=Path.Combine(root,"34_助残机器人咖啡厅_语音增强版");
   if(i==2&&File.Exists(Path.Combine(upgrade,"server.mjs"))&&File.Exists(Path.Combine(upgrade,"web","voice.mjs")))path=upgrade;
   if(File.Exists(Path.Combine(path,"server.mjs")))list.Add(new Project(ids[i],path));
  }
  return list;
 }
 public static string Discover(string kind){
  string[] home={Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)};
  string suffix=kind=="node"?@"nodejs\node.exe":kind=="Edge"?@"Microsoft\Edge\Application\msedge.exe":@"Google\Chrome\Application\chrome.exe";
  foreach(var p in home){if(String.IsNullOrEmpty(p))continue;var full=Path.Combine(p,suffix);if(File.Exists(full))return full;}
  if(kind=="node"){
   string local=Path.Combine(home[2],"Programs",suffix);
   if(File.Exists(local))return local;
   foreach(string d in (Environment.GetEnvironmentVariable("PATH")??"").Split(';')){
    try{if(Path.IsPathRooted(d)&&File.Exists(Path.Combine(d,"node.exe")))return Path.Combine(d,"node.exe");}catch{}
   }
  }
  return null;
 }
 static bool SupportsDatabase(string node){
  const string script="const [major,minor]=process.versions.node.split('.').map(Number);if(process.arch!=='x64'||major<22||(major===22&&minor<13)||typeof require('node:sqlite').DatabaseSync!=='function')process.exit(1)";
  var check=new ProcessStartInfo(node,"--no-warnings -e \""+script+"\""){
   UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden
  };
  using(var test=Process.Start(check)){
   if(!test.WaitForExit(5000)){test.Kill();return false;}
   return test.ExitCode==0;
  }
 }
 static byte[] Get(string address,int limit){
  var req=(HttpWebRequest)WebRequest.Create(address);
  req.Proxy=null;req.AllowAutoRedirect=false;req.Timeout=1450;req.ReadWriteTimeout=1450;req.KeepAlive=false;
  using(var res=(HttpWebResponse)req.GetResponse()){
   if(res.StatusCode!=HttpStatusCode.OK||res.ContentLength>limit)return null;
   using(var s=res.GetResponseStream())using(var b=new MemoryStream()){
    var buffer=new byte[8192];int read;while((read=s.Read(buffer,0,buffer.Length))>0){b.Write(buffer,0,read);if(b.Length>limit)return null;}
    return b.ToArray();
   }
  }
 }
 static bool Available(int n){
  var socket=new TcpListener(IPAddress.Loopback,n);
  try{socket.ExclusiveAddressUse=true;socket.Start();return true;}catch{return false;}finally{socket.Stop();}
 }
 static string Base(int n){return "http://127.0.0.1:"+n+"/";}
 public bool Match(int n){
  try{
   var html=Get(Base(n),131072);
   if(html==null||!Encoding.UTF8.GetString(html).Contains(ident))return false;
   if(voice){
    if(!Encoding.UTF8.GetString(html).Contains("voice-feedback"))return false;
    // An old process can serve newer files after an in-place update.
    var status=Get(Base(n)+"api/version",4096);
    if(status==null||!Regex.IsMatch(Encoding.UTF8.GetString(status),
      "\"productVersion\"\\s*:\\s*\""+Regex.Escape(Release)+"\""))return false;
   }
   var b=Get(Base(n)+main,1024*1024);
   return b!=null&&File.ReadAllBytes(Path.Combine(folder,"web",main)).SequenceEqual(b);
  }catch{return false;}
 }
 public void Stop(){
  var reference=owned;owned=null;pin=null;
  if(reference==null)return;
  try{if(!reference.HasExited){reference.Kill();reference.WaitForExit(2500);}}catch{}finally{reference.Dispose();}
 }
 public string Ensure(bool testing){
  var serial=new Mutex(false,"Local\\SAIG-Open-v3-"+port);
  bool hasLock=false;
  try{
   try{hasLock=serial.WaitOne(14000);}catch(AbandonedMutexException){hasLock=true;}
   if(!hasLock)throw new Exception("另一窗口正在启动，请稍后重试。");
   int slot=0;
   if(!File.Exists(Path.Combine(folder,"web",main)))throw new Exception("请完整解压整个文件夹后再试。");
   if(Running && url!=null && Match(new Uri(url).Port))return "本窗口服务已就绪";
   if(Running)throw new Exception("已启动的服务尚未响应，稍后请重试。");
   var candidates=voice&&port==9036
    ? new[]{9036,10036,10136,10236}
    : new[]{port,port+1000,port+1100,port+1200};
   foreach(int n in candidates){
    if(Available(n)){if(slot==0)slot=n;continue;}
    if(Match(n)){url=Base(n);return "已连接正在运行的服务";}
   }
   if(slot==0)throw new Exception("候选端口均在使用。请保留其他服务，稍后重试。");
   string node=Discover("node");
   if(node==null)throw new Exception("未找到 Node.js，请安装 22.13+ x64（推荐 24 LTS）。");
   if(voice&&!SupportsDatabase(node))throw new Exception("请安装 Node.js 22.13+ x64（推荐 24 LTS）。");
   var options=new ProcessStartInfo(node,"\""+Path.Combine(folder,"server.mjs")+"\" --port "+slot+" --no-open"+(testing&&id=="34"?" --memory":""));
   options.WorkingDirectory=folder;options.UseShellExecute=false;options.CreateNoWindow=true;options.WindowStyle=ProcessWindowStyle.Hidden;
   options.RedirectStandardOutput=true;options.StandardOutputEncoding=Encoding.UTF8;options.RedirectStandardError=true;options.StandardErrorEncoding=Encoding.UTF8;
   var proc=new Process{StartInfo=options};
   // If the preferred port is claimed during startup, Node may use a fallback.
   int listeningPort=voice?0:slot;
   proc.OutputDataReceived+=delegate(object sender,DataReceivedEventArgs e){
    if(voice&&e.Data!=null){
     var address=Regex.Match(e.Data,@"http://127\.0\.0\.1:(\d{4,5})/");
     int actual;
     if(address.Success&&Int32.TryParse(address.Groups[1].Value,out actual)&&candidates.Contains(actual))
      Interlocked.Exchange(ref listeningPort,actual);
     return;
    }
    if(id!="32"||e.Data==null||testing)return;
    var match=Regex.Match(e.Data,@"Desk PIN\s+([0-9A-Za-z-]+)");
    if(match.Success)pin=match.Groups[1].Value;
   };
   proc.ErrorDataReceived+=delegate{};
   owned=proc;
   proc.Start();proc.BeginOutputReadLine();proc.BeginErrorReadLine();
   for(int i=0;i<72;i++){
    Thread.Sleep(110);
    if(proc.HasExited)break;
    int actual=Volatile.Read(ref listeningPort);
    if(actual!=0&&Match(actual)){
     url=Base(actual);
     return actual==port?"已在本窗口启动":"原端口被占用，已切换端口";
    }
   }
   Stop();
   if(Match(slot)){url=Base(slot);return "已连接正在运行的服务";}
   throw new Exception("服务未就绪。请确认 Node.js 22.13+ x64 及目录可写。");
  }finally {if(hasLock)serial.ReleaseMutex();serial.Dispose();}
 }
 public static string Open(string target,bool other){
  foreach(var name in (other?new[]{"Edge","Chrome"}:new[]{"Chrome","Edge"})){
   var app=Discover(name);if(app==null)continue;
   try{Process.Start(new ProcessStartInfo(app,"--new-window \""+target+"\""){UseShellExecute=false});return name;}catch{}
  }
  Process.Start(new ProcessStartInfo(target){UseShellExecute=true});return "默认浏览器";
 }
}
sealed class Hub:Form{
 static Color Green=Color.FromArgb(17,78,65),Ink=Color.FromArgb(28,49,45),Mute=Color.FromArgb(66,94,84),Off=Color.FromArgb(242,245,241);
 List<Project> projects;
 string auto;
 int working;
 List<Button> actions=new List<Button>();
 Font F(float n,bool b){return new Font("Microsoft YaHei UI",n,b?FontStyle.Bold:FontStyle.Regular,GraphicsUnit.Point);}
 Label TextAt(Control z,string title,int x,int y,int w,int h,float size,bool b,Color color){
  var l=new Label{Text=title,AutoSize=false,ForeColor=color,BackColor=Color.Transparent,Font=F(size,b),TextAlign=ContentAlignment.MiddleLeft};l.SetBounds(x,y,w,h);z.Controls.Add(l);return l;
 }
 Button Btn(Control z,string title,int x,int y,int w,int h,bool primary){
  var b=new Button{Text=title,Font=F(10,true),FlatStyle=FlatStyle.Flat,BackColor=primary?Green:Off,ForeColor=primary?Color.White:Green,Cursor=Cursors.Hand,UseVisualStyleBackColor=false};
  b.FlatAppearance.BorderSize=0;b.SetBounds(x,y,w,h);z.Controls.Add(b);return b;
 }
 public Hub(List<Project> ps,string mode){
  projects=ps;auto=mode;Text="SAIG  ·  本机启动台";StartPosition=FormStartPosition.CenterScreen;
  AutoScaleMode=AutoScaleMode.Dpi;AutoScaleDimensions=new SizeF(96F,96F);Font=F(10,false);BackColor=Off;FormBorderStyle=FormBorderStyle.FixedSingle;
  MaximizeBox=false;ClientSize=new Size(674,154+ps.Count*146);
  TextAt(this,ps.Count>1?"本机启动台":ps[0].name+"  ·  "+ps[0].label,22,13,625,41,17,true,Ink);
  TextAt(this,"重复打开会连接同版服务。请保留本窗口，演示中可将它最小化。",24,54,628,26,10,false,Mute);
  for(int i=0;i<ps.Count;i++)AddRow(ps[i],i);
  int y=91+ps.Count*146;
  TextAt(this,"页面没有出现时，可点「换浏览器」或把上方地址复制到浏览器。",24,y,630,28,9.8f,false,Mute);
  TextAt(this,"本机使用  ·  关闭前会提示本次启动的项目  ·  版本 "+Project.Release,24,y+27,630,23,9,false,Mute);
  FormClosing+=delegate(object sender,FormClosingEventArgs e){
   if(working>0&&e.CloseReason==CloseReason.UserClosing){e.Cancel=true;MessageBox.Show("正在连接，请稍后再关闭。","启动中");return;}
   var started=projects.Where(p=>p.Running).ToArray();
   if(started.Length>0&&e.CloseReason==CloseReason.UserClosing&&MessageBox.Show(this,"本次启动的 "+String.Join("、",started.Select(a=>a.name))+" 将停止。\n请先保存工作。\n\n确定结束本次演示吗？","结束演示",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes){e.Cancel=true;return;}
   foreach(var p in started)p.Stop();
  };
  Shown+=delegate{for(int i=0;i<ps.Count;i++)if(ps.Count==1||auto==ps[i].id)actions[i].PerformClick();};
 }
 void AddRow(Project p,int i){
  var panel=new Panel{BackColor=Color.White};panel.SetBounds(22,92+i*146,630,134);Controls.Add(panel);
  TextAt(panel,p.id+"   /   "+p.name+"    "+p.label,16,8,445,31,12.6f,true,Ink);
  var state=TextAt(panel,"点击右侧按钮启动",17,41,448,28,9.7f,false,Mute);
  var address=new TextBox{ReadOnly=true,Text="",Font=F(10,false),ForeColor=Green,BackColor=Off,BorderStyle=BorderStyle.FixedSingle,AccessibleName=p.name+"本机地址"};
  address.SetBounds(18,84,214,30);panel.Controls.Add(address);
  var start=Btn(panel,"启动并打开",473,18,138,49,true);actions.Add(start);
  var copy=Btn(panel,"复制网址",240,79,91,36,false);
  var second=Btn(panel,"换浏览器",340,79,97,36,false);
  var extra=Btn(panel,p.id=="32"?"前台入口":"项目文件夹",451,79,160,36,false);
  copy.Enabled=second.Enabled=false;extra.Enabled=p.id!="32";
  start.Click+=async delegate{
   start.Enabled=false;copy.Enabled=second.Enabled=false;working++;state.ForeColor=Mute;state.Text="正在检查服务与端口…";
   try{
    var result=await Task.Run(()=>p.Ensure(false));address.Text=p.Link;
    copy.Enabled=second.Enabled=extra.Enabled=true;start.Text="再次打开";
    state.Text=result+"  ·  已请求 "+Project.Open(p.Link,false)+" 打开";state.ForeColor=Green;
   }catch(Exception ex){state.ForeColor=Color.Maroon;state.Text=ex.Message;}
   finally{start.Enabled=true;working--;}
  };
  copy.Click+=delegate{try{Clipboard.SetText(p.Link);state.Text="已复制，粘贴到浏览器地址栏后按回车。";}catch{address.SelectAll();address.Focus();state.Text="请按 Ctrl+C 复制选中的网址。";}};
  second.Click+=async delegate{
   second.Enabled=false;
   try{
    var link=p.Link;
    if(!await Task.Run(()=>p.Match(new Uri(link).Port))){
     state.Text="未找到同版服务，请点「再次打开」重新连接。";return;
    }
    state.Text="已请求 "+Project.Open(link,true)+" 打开，请查看新窗口。";
   }catch{state.Text="请复制左侧网址到浏览器地址栏。";}
   finally{second.Enabled=true;}
  };
  extra.Click+=delegate{
   try{
    if(p.id=="32"){
     if(MessageBox.Show(this,p.Running&&!String.IsNullOrEmpty(p.pin)?"本次前台口令仅交给前台操作者。\n\n"+p.pin+"\n\n打开前台页面？":"前台口令在首次启动的窗口内。\n\n打开前台页面？","前台入口",MessageBoxButtons.OKCancel)==DialogResult.OK)Project.Open(p.url+"desk",false);
    }else Process.Start(new ProcessStartInfo(p.folder){UseShellExecute=true});
   }catch{state.Text="无法打开，请查看项目文件夹。";}
  };
 }
 [STAThread] static int Main(string[] args){
  bool verify=args.Contains("--check")||args.Contains("--isolated");
  List<Project> ps=null;
  try{
   ps=Project.Find(AppDomain.CurrentDomain.BaseDirectory);
   if(ps.Count==0)throw new Exception("请先完整解压项目。启动台与项目文件夹应放在一起。");
   if(args.Contains("--preview")){
    Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
    using(var w=new Hub(ps,""))using(var b=new Bitmap(w.ClientSize.Width,w.ClientSize.Height))using(var view=new Panel{Size=w.ClientSize,BackColor=w.BackColor}){
     while(w.Controls.Count>0)view.Controls.Add(w.Controls[0]);view.CreateControl();view.DrawToBitmap(b,new Rectangle(0,0,b.Width,b.Height));b.Save(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"ui-check.png"));
    }
    return 0;
   }
   if(verify){
    Console.SetOut(new StreamWriter(Console.OpenStandardOutput(),new UTF8Encoding(false)){AutoFlush=true});
    Console.SetError(new StreamWriter(Console.OpenStandardError(),new UTF8Encoding(false)){AutoFlush=true});
    foreach(var p in ps){
     bool isol=args.Contains("--isolated");if(isol)p.port=p.voice?8736:p.port+700;
     var info=p.Ensure(true);
     if(!p.Match(new Uri(p.url).Port))throw new Exception("首页核验未通过。");
     Console.WriteLine(p.id+" "+info+" "+p.Link+" "+p.Ensure(true));
    }
    if(args.Contains("--hold"))Thread.Sleep(19000);
    return 0;
   }
   Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
   Application.Run(new Hub(ps,args.Length>0?args[0]:""));return 0;
  }catch(Exception e){
   if(verify||args.Contains("--preview"))Console.Error.WriteLine(e.Message);else MessageBox.Show(e.Message,"SAIG 启动提示",MessageBoxButtons.OK,MessageBoxIcon.Warning);
   return 1;
  }finally{if(ps!=null)foreach(var p in ps)p.Stop();}
 }
}
