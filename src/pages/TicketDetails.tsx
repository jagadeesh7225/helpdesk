import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { ArrowLeft, AlertCircle, Send } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { useToast } from '@/hooks/use-toast';

const TicketDetails = () => {
  const { id } = useParams<{ id: string }>();
  const { user, userRole, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [ticket, setTicket] = useState<any>(null);
  const [comments, setComments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [newComment, setNewComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');

  useEffect(() => {
    if (!authLoading && !user) {
      navigate('/auth');
    }
  }, [user, authLoading, navigate]);

  useEffect(() => {
    if (user && id) {
      fetchTicketDetails();
      fetchComments();
    }
  }, [user, id]);

  const fetchTicketDetails = async () => {
    const { data, error } = await supabase
      .from('tickets')
      .select(`
        *,
        creator:profiles!tickets_created_by_fkey(id, email, full_name),
        assignee:profiles!tickets_assigned_to_fkey(id, email, full_name)
      `)
      .eq('id', id)
      .single();

    if (error) {
      console.error('Error fetching ticket:', error);
      toast({
        variant: 'destructive',
        title: 'Error',
        description: 'Failed to load ticket details',
      });
    } else {
      setTicket(data);
      setStatus(data.status);
      setPriority(data.priority);
    }
    
    setLoading(false);
  };

  const fetchComments = async () => {
    const { data, error } = await supabase
      .from('comments')
      .select(`
        *,
        user:profiles!comments_user_id_fkey(id, email, full_name)
      `)
      .eq('ticket_id', id)
      .order('created_at', { ascending: true });

    if (!error && data) {
      setComments(data);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!newComment.trim() || !user) return;
    
    setIsSubmitting(true);

    const { error } = await supabase.functions.invoke(`add-comment/${id}/comments`, {
      body: { content: newComment },
    });

    if (error) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: error.message || 'Failed to add comment',
      });
    } else {
      setNewComment('');
      fetchComments();
      toast({
        title: 'Success',
        description: 'Comment added',
      });
    }
    
    setIsSubmitting(false);
  };

  const handleUpdateTicket = async () => {
    if (!ticket || !userRole || !['agent', 'admin'].includes(userRole)) return;
    
    setIsSubmitting(true);

    const { error } = await supabase.functions.invoke(`update-ticket/${id}`, {
      body: {
        status,
        priority,
        version: ticket.version,
      },
    });

    if (error) {
      const errorData = error.message ? JSON.parse(error.message) : error;
      toast({
        variant: 'destructive',
        title: 'Error',
        description: errorData?.error?.message || 'Failed to update ticket',
      });
      if (errorData?.error?.code === 'CONFLICT') {
        fetchTicketDetails();
      }
    } else {
      toast({
        title: 'Success',
        description: 'Ticket updated',
      });
      fetchTicketDetails();
    }
    
    setIsSubmitting(false);
  };

  const canEdit = userRole && ['agent', 'admin'].includes(userRole);

  if (authLoading || !user || loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-background via-secondary/10 to-accent/10">
        <header className="border-b border-border/50 bg-card/80 backdrop-blur-sm">
          <div className="container mx-auto px-4 py-4">
            <Skeleton className="h-10 w-32" />
          </div>
        </header>
        <main className="container mx-auto px-4 py-8 max-w-4xl">
          <Skeleton className="h-64 w-full" />
        </main>
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p>Ticket not found</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-secondary/10 to-accent/10">
      <header className="border-b border-border/50 bg-card/80 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-4">
          <Button variant="ghost" onClick={() => navigate('/tickets')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Tickets
          </Button>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-4xl space-y-6">
        <Card className="border-border/50">
          <CardHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <CardTitle className="text-2xl flex items-center gap-2">
                  {ticket.title}
                  {ticket.sla_breached && (
                    <AlertCircle className="h-5 w-5 text-destructive" />
                  )}
                </CardTitle>
                <CardDescription className="mt-2">
                  Created {formatDistanceToNow(new Date(ticket.created_at), { addSuffix: true })} by {ticket.creator?.full_name || ticket.creator?.email}
                </CardDescription>
              </div>
              <div className="flex flex-col gap-2">
                {canEdit ? (
                  <>
                    <Select value={priority} onValueChange={setPriority}>
                      <SelectTrigger className="w-32">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="low">Low</SelectItem>
                        <SelectItem value="medium">Medium</SelectItem>
                        <SelectItem value="high">High</SelectItem>
                        <SelectItem value="urgent">Urgent</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select value={status} onValueChange={setStatus}>
                      <SelectTrigger className="w-32">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="open">Open</SelectItem>
                        <SelectItem value="in_progress">In Progress</SelectItem>
                        <SelectItem value="resolved">Resolved</SelectItem>
                        <SelectItem value="closed">Closed</SelectItem>
                      </SelectContent>
                    </Select>
                  </>
                ) : (
                  <>
                    <Badge>{ticket.priority}</Badge>
                    <Badge>{ticket.status.replace('_', ' ')}</Badge>
                  </>
                )}
              </div>
            </div>
            {ticket.sla_deadline && (
              <p className="text-sm text-muted-foreground mt-4">
                SLA Deadline: {new Date(ticket.sla_deadline).toLocaleString()} 
                {ticket.sla_breached && <span className="text-destructive ml-2">(Breached)</span>}
              </p>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="whitespace-pre-wrap">{ticket.description}</p>
            
            {canEdit && (status !== ticket.status || priority !== ticket.priority) && (
              <Button onClick={handleUpdateTicket} disabled={isSubmitting}>
                {isSubmitting ? 'Updating...' : 'Save Changes'}
              </Button>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/50">
          <CardHeader>
            <CardTitle>Comments</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {comments.length === 0 ? (
              <p className="text-muted-foreground text-center py-8">No comments yet</p>
            ) : (
              comments.map((comment) => (
                <div key={comment.id} className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm">
                      {comment.user?.full_name || comment.user?.email}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(comment.created_at), { addSuffix: true })}
                    </span>
                  </div>
                  <p className="text-sm whitespace-pre-wrap">{comment.content}</p>
                  <Separator />
                </div>
              ))
            )}

            <form onSubmit={handleAddComment} className="space-y-4">
              <Textarea
                placeholder="Add a comment..."
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                rows={3}
                maxLength={1000}
              />
              <Button type="submit" disabled={isSubmitting || !newComment.trim()}>
                <Send className="h-4 w-4 mr-2" />
                {isSubmitting ? 'Posting...' : 'Post Comment'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </main>
    </div>
  );
};

export default TicketDetails;
