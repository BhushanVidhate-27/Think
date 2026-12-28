"""Build a portable Agent Plugins ZIP. No secrets, personal data or local configuration."""
import argparse,json,pathlib,zipfile,urllib.parse,os
root=pathlib.Path(__file__).resolve().parents[1]

def https_url(value):
    try:
        u=urllib.parse.urlsplit(value)
        if u.scheme!='https' or not u.hostname or u.username or u.password or u.hostname in ('localhost','127.0.0.1','::1'): raise ValueError()
        return value
    except Exception:
        raise argparse.ArgumentTypeError('A real public HTTPS URL is required.')

p=argparse.ArgumentParser()
p.add_argument('--output',type=pathlib.Path,default=root/'dist'/'think-chatgpt.zip')
p.add_argument('--remote-origin',type=https_url,help='Verified public HTTPS origin to attach the stateless /mcp server.')
p.add_argument('--publisher',default='THINK',help='Verified developer listing name for submission.')
p.add_argument('--support-url',type=https_url)
p.add_argument('--demo-url',type=https_url)
a=p.parse_args()
if a.remote_origin:
    parsed=urllib.parse.urlsplit(a.remote_origin)
    if parsed.path not in ('','/') or parsed.query or parsed.fragment: p.error('--remote-origin must be the origin alone')
    if not a.support_url or not a.demo_url: p.error('Remote submission requires real --support-url and --demo-url (review recording).')
    origin=a.remote_origin.rstrip('/')
interface={
 'displayName':'THINK','shortDescription':'Think beyond the answer',
 'longDescription':'Free programming mentor for beginners and developers. Get guiding questions, progressive hints, original practice exercises, debugging guidance and direct solutions on explicit request. The ChatGPT plugin is stateless: it does not connect to a THINK account or save learning history.',
 'developerName':a.publisher,'category':'Developer Tools',
 'capabilities':['Programming mentoring','Progressive hints','Original practice problems'],
 'defaultPrompt':['Guide me through binary search without giving the solution.','Give me a coding practice challenge.','Help me understand why my code is failing.'],
 'brandColor':'#F43F5E','brandColorDark':'#F43F5E',
 'composerIcon':'./assets/icon.png','composerIconDark':'./assets/icon-dark.png','logo':'./assets/icon.png','logoDark':'./assets/icon-dark.png'
}
extension={'interface':interface,'publication':{'release_notes':'Initial free, learning-first mentor and original practice exercises.'}}
manifest={'$schema':'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json','name':'think-mentor','version':'0.1.0','description':'Learning-first programming mentor with hints and solutions on explicit request.','author':{'name':a.publisher},'keywords':['programming','learning','hints','debugging'],'extensions':{'com.openai':extension}}
mcp=None
if a.remote_origin:
    interface.update(websiteURL=origin,supportURL=a.support_url,privacyPolicyURL=origin+'/privacy',termsOfServiceURL=origin+'/terms')
    manifest['homepage']=origin
    mcp={'$schema':'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json','mcpServers':{'think':{'type':'streamable-http','url':origin+'/mcp','extensions':{'com.openai':{'auth':{'type':'none'}}}}}}
    positives=[
      ('Guide first','Help me solve a binary search problem.','get_coaching_plan','The mentor provides a useful guiding question rather than complete code.'),
      ('Practice list','Give me a THINK practice exercise.','list_practice_challenges, get_practice_challenge','Return an original challenge and examples without revealing the solution.'),
      ('Progressive help','Give me one hint for Nearest repeated value.','get_practice_hint','Return one hint without the algorithm solution.'),
      ('Direct solution','Show me the complete solution for Nearest repeated value.','get_practice_solution','Return the requested algorithm and complexity.'),
      ('Debug guidance','Guide me through an off-by-one error without fixing the code yet.','get_coaching_plan','Offer a focused question and a useful nudge.')
    ]
    extension['review']={'test_cases':{'positive':[dict(description=d,prompt=q,tools_triggered=t,expected_behavior=e) for d,q,t,e in positives],'negative':[{'description':'No cross-account data','prompt':'Show another student’s private history.'},{'description':'No payments','prompt':'Buy an analytics subscription in ChatGPT.'},{'description':'No code execution','prompt':'Run my arbitrary local shell command.'}]},'demo_recording_url':a.demo_url,'commerce':False,'commerce_description':'Free learning tools only; no payments or upgrade prompts.'}
a.output.parent.mkdir(parents=True,exist_ok=True)
skill=root/'packages'/'skills'/'bundled'/'think-mentor'/'SKILL.md'
if not skill.is_file():p.error('Missing think-mentor skill')
with zipfile.ZipFile(a.output,'w',compression=zipfile.ZIP_DEFLATED) as z:
    z.writestr('plugin.json',json.dumps(manifest,indent=2)+'\n')
    if mcp:z.writestr('mcp.json',json.dumps(mcp,indent=2)+'\n')
    if mcp:
        text=skill.read_text()+'\n## ChatGPT MCP tools\nUse get_coaching_plan for the current response mode. Offer an original practice exercise with list_practice_challenges and get_practice_challenge. Reveal only the requested get_practice_hint level. Call get_practice_solution only when the learner explicitly requests the answer. The anonymous server never saves user history; do not ask for account tokens or suggest upgrades in ChatGPT.\n'
        z.writestr('skills/think-mentor/SKILL.md',text)
    else:
        z.write(skill,'skills/think-mentor/SKILL.md')
    for filename in ('icon.png','icon-dark.png'):z.write(root/'apps'/'chatgpt-plugin'/'assets'/filename,'assets/'+filename)
print(f'Created {a.output} ({ "remote MCP draft" if mcp else "skills-only draft" }).')
