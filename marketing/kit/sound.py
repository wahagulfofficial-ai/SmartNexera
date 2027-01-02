"""Original background music: sound.py out.wav seconds variant mark,mark"""
import sys
import numpy as np,wave
out,D,V,marks=sys.argv[1],float(sys.argv[2]),int(sys.argv[3]),[float(x) for x in sys.argv[4].split(',')]
sr=44100;n=int(sr*D);key=[0,3,-2,5,2,-4][V%6];bpm=[104,96,112,100,92,108][V%6];o=np.zeros(n)
def add(t,s,g):
    i=int(t*sr);s=s[:max(0,n-i)];o[i:i+len(s)]+=s*g
def pl(f,d=1.4,k=4):
    t=np.arange(int(sr*d))/sr;return (np.sin(2*np.pi*f*t)+.35*np.sin(4*np.pi*f*t)+.12*np.sin(6*np.pi*f*t))*np.exp(-k*t)*np.minimum(1,t/.006)
def pad(fs,d):
    t=np.arange(int(sr*d))/sr;e=np.minimum(1,t/.5)*np.minimum(1,(d-t)/.5);return sum(np.sin(2*np.pi*f*t+np.sin(t*3)*.3) for f in fs)*e
H=lambda m:440*2**((m+key-69)/12)
ch=[[57,60,64,67],[53,57,60,64],[48,55,60,64],[55,59,62,67]];B=60/bpm
for b in range(40):
    c=ch[b%4];t=b*4*B
    if t>D:break
    add(t,pad([H(x) for x in c],4*B+.4),.035)
    for k in range(8):add(t+k*B/2,pl(H(c[[0,2,1,3,2,1,3,2][k]]+12)),.11)
    add(t,pl(H(c[0]-12),1.6,2.5),.2)
    if t>3:
        for k in range(4):
            x=np.arange(int(sr*.2))/sr;add(t+k*B,np.sin(2*np.pi*(50*x+4*(1-np.exp(-x*30))))*np.exp(-16*x),.3)
for t in marks:add(t,pl(1318,.5,9),.22);add(t+.09,pl(1760,.5,9),.22)
x=np.arange(n)/sr;o*=np.minimum(1,(D-x)/1.5);o=np.tanh(o*1.1);o*=.8/abs(o).max()
w=wave.open(out,'wb');w.setparams((1,2,sr,0,'NONE',''));w.writeframes((o*32767).astype('<i2').tobytes())
